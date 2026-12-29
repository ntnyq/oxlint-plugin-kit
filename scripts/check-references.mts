import { spawnSync } from 'node:child_process'
import {
  globSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { join } from 'node:path'
import { marked } from 'marked'
import { parseSync } from 'oxc-parser'
import packageJson from '../package.json' with { type: 'json' }

/**
 * Directory containing the skill's Markdown references, relative to the package root.
 */
const REFERENCES_DIR = 'skills/oxlint-plugin-kit/references'

/**
 * Commands for the runners used by the reference examples. Resolve local binaries
 * from the repository root so the examples use the locked development dependencies.
 */
const RUNNER_COMMANDS = {
  node: [process.execPath, '--test', '--test-reporter=dot'],
  vitest: [process.execPath, 'node_modules/vitest/vitest.mjs', 'run'],
  bun: ['bun', 'test'],
  mocha: [process.execPath, 'node_modules/mocha/bin/mocha.js', '--ui', 'bdd'],
  jest: [
    process.execPath,
    '--experimental-vm-modules',
    'node_modules/jest/bin/jest.js',
    '--runInBand',
    '--config={"transform":{}}',
    '--runTestsByPath',
  ],
  rstest: [process.execPath, 'node_modules/@rstest/core/bin/rstest.js', 'run'],
} as const

/**
 * Parse declarations and examples with the same module syntax rules.
 */
function parseModule(filename: string, code: string) {
  const result = parseSync(filename, code)

  if (result.errors.length) {
    throw new Error(
      `${filename}: ${result.errors.map(issue => issue.message).join('\n')}`,
    )
  }

  return result.module
}

/**
 * Keep names distinct across entry points and count overloaded functions once.
 * @returns A map from each module-qualified export name to whether it requires a value import.
 */
function getPublicExports() {
  const publicExports = new Map<string, boolean>()

  for (const [exportPath, exportEntry] of Object.entries(packageJson.exports)) {
    if (exportPath === './package.json') {
      continue
    }

    if (typeof exportEntry === 'string') {
      throw new Error(`Missing declarations for ${exportPath}`)
    }

    const moduleSpecifier = packageJson.name + exportPath.slice(1)

    // Declarations include both types and values. Require value imports for
    // names that also appear in the JavaScript bundle.
    for (const filename of [exportEntry.types, exportEntry.default]) {
      const parsedModule = parseModule(filename, readFileSync(filename, 'utf8'))

      for (const exportStatement of parsedModule.staticExports) {
        for (const { exportName } of exportStatement.entries) {
          if (!exportName.name) {
            throw new Error(`Expected a named export in ${filename}`)
          }

          publicExports.set(
            `${moduleSpecifier}#${exportName.name}`,
            filename === exportEntry.default,
          )
        }
      }
    }
  }

  return publicExports
}

/**
 * Preserve child output and exit status. Returning on failure lets the caller
 * remove temporary sources before Node exits.
 * @returns Whether the command exited with status zero.
 */
function runCommand(
  [command, ...args]: readonly [string, ...string[]],
  files: string[],
) {
  const result = spawnSync(command, [...args, ...files], { stdio: 'inherit' })

  if (result.error) {
    throw result.error
  }

  if (result.status !== 0) {
    process.exitCode = result.status ?? 1
  }

  return result.status === 0
}

/**
 * Enumerate JS and TS fences, including examples nested inside lists.
 * @yields A fixture or runnable example named after its source file and block number.
 */
function* iterateReferenceExamples() {
  for (const referenceFile of globSync('**/*.md', {
    cwd: REFERENCES_DIR,
  }).toSorted()) {
    const markdown = readFileSync(join(REFERENCES_DIR, referenceFile), 'utf8')
    const codeBlocks: { lang: string; text: string }[] = []

    marked.walkTokens(marked.lexer(markdown), token => {
      if (token.type === 'code' && token.lang) {
        codeBlocks.push({ lang: token.lang, text: token.text })
      }
    })

    let exampleIndex = 0

    for (const block of codeBlocks) {
      const [language, exampleMode] = block.lang.split(/\s+/u)
      const isTypeScript = language === 'ts' || language === 'typescript'

      if (!isTypeScript && language !== 'js' && language !== 'javascript') {
        continue
      }

      exampleIndex++

      if (block.lang === 'js fixture') {
        yield {
          filename: 'cases.mjs',
          code: block.text,
          runner: undefined,
          isTypeScript,
        }
        continue
      }

      const filenameStem = referenceFile.slice(0, -3).replaceAll(/[\\/]/gu, '-')
      const filename = `${filenameStem}-${exampleIndex}.test.${isTypeScript ? 'mts' : 'mjs'}`

      if (exampleMode === 'adapters') {
        for (const runner of Object.keys(RUNNER_COMMANDS)) {
          const code = block.text.replaceAll(
            `${packageJson.name}/node-tester`,
            `${packageJson.name}/${runner}-tester`,
          )

          yield {
            filename: runner + '-' + filename,
            code,
            runner,
            isTypeScript,
          }
        }

        continue
      }

      const imports = parseModule(filename, block.text).staticImports
      const testerImport = imports.find(
        importStatement =>
          importStatement.moduleRequest.value.startsWith(packageJson.name + '/')
          && importStatement.moduleRequest.value.endsWith('-tester'),
      )
      const runner =
        testerImport?.moduleRequest.value.slice(
          packageJson.name.length + 1,
          -'-tester'.length,
        ) ?? 'node'

      if (!Object.hasOwn(RUNNER_COMMANDS, runner)) {
        throw new Error(`Unknown runner in ${referenceFile}: ${runner}`)
      }

      yield { filename, code: block.text, runner, isTypeScript }
    }
  }
}

/**
 * Write examples inside the package for ESM self-references. Count named imports
 * in checked examples only. TypeScript rejects unused bindings.
 */
function checkReferenceExamples(tempDir: string) {
  const uncoveredExports = getPublicExports()
  const exportCount = uncoveredExports.size
  const typeScriptFiles: string[] = []
  const filesByRunner = new Map<string, string[]>()

  for (const {
    filename,
    code,
    runner,
    isTypeScript,
  } of iterateReferenceExamples()) {
    const examplePath = join(tempDir, filename)

    writeFileSync(examplePath, code)

    if (!runner) {
      continue
    }

    const runnerFiles = filesByRunner.get(runner) ?? []

    runnerFiles.push(examplePath)
    filesByRunner.set(runner, runnerFiles)

    if (isTypeScript) {
      typeScriptFiles.push(examplePath)

      for (const importStatement of parseModule(examplePath, code)
        .staticImports) {
        for (const { importName, isType } of importStatement.entries) {
          const exportKey = `${importStatement.moduleRequest.value}#${importName.name}`

          if (!isType || !uncoveredExports.get(exportKey)) {
            uncoveredExports.delete(exportKey)
          }
        }
      }
    }
  }

  if (!exportCount || !typeScriptFiles.length || uncoveredExports.size) {
    throw new Error(
      `Missing typed examples for ${uncoveredExports.size} of ${exportCount} exports:\n${[...uncoveredExports.keys()].toSorted().join('\n')}`,
    )
  }

  console.log(
    `Checking ${exportCount} exports and ${typeScriptFiles.length} TypeScript examples`,
  )

  if (
    !runCommand(
      [
        process.execPath,
        'node_modules/typescript/bin/tsc',
        '--ignoreConfig',
        '--noEmit',
        '--strict',
        '--verbatimModuleSyntax',
        '--noUnusedLocals',
        '--noUnusedParameters',
        '--noUncheckedIndexedAccess',
        '--skipLibCheck',
        '--target',
        'esnext',
        '--module',
        'nodenext',
        '--types',
        'node,bun',
      ],
      typeScriptFiles,
    )
  ) {
    return
  }

  for (const [runner, command] of Object.entries(RUNNER_COMMANDS)) {
    const runnerFiles = filesByRunner.get(runner)

    if (!runnerFiles?.length) {
      throw new Error(`Missing ${runner} examples`)
    }

    console.log(`Running ${runnerFiles.length} examples with ${runner}`)

    if (!runCommand(command, runnerFiles)) {
      return
    }
  }
}

mkdirSync('temp', { recursive: true })

/**
 * Isolate concurrent checks and avoid leaving test files for Vitest to discover.
 */
const tempDir = mkdtempSync('temp/references-')

try {
  checkReferenceExamples(tempDir)
} finally {
  rmSync(tempDir, { recursive: true, force: true })
}
