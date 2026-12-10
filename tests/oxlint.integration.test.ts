import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'tsdown'
import { expect, it } from 'vitest'

const oxlintPath = fileURLToPath(
  new URL('../node_modules/oxlint/bin/oxlint', import.meta.url),
)
const tscPath = fileURLToPath(
  new URL('../node_modules/typescript/bin/tsc', import.meta.url),
)
const pluginPath = fileURLToPath(
  new URL('../scripts/oxlint.ts', import.meta.url),
)

it.each([
  {
    name: 'a block @ts-expect-error directive',
    source: '/** @ts-expect-error */\nexport const count: number = "invalid"\n',
  },
  {
    name: 'a block @ts-ignore directive',
    source: '/** @ts-ignore */\nexport const count: number = "invalid"\n',
  },
  {
    name: 'a preceding @ts-expect-error directive',
    source:
      '// @ts-expect-error\n/** Count. */ export const count: number = "invalid"\n',
  },
  {
    name: 'a preceding @ts-ignore directive',
    source:
      '// @ts-ignore\n/** Count. */ export const count: number = "invalid"\n',
  },
])('preserves type checking with $name during --fix', ({ source }) => {
  const directory = mkdtempSync(join(tmpdir(), 'oxlint-plugin-kit-oxlint-'))
  const sourcePath = join(directory, 'constants.ts')
  const lintConfigPath = join(directory, 'oxlint.json')
  const tsconfigPath = join(directory, 'tsconfig.json')

  try {
    writeFileSync(sourcePath, source)
    writeFileSync(
      lintConfigPath,
      JSON.stringify({
        plugins: [],
        jsPlugins: [pluginPath],
        categories: { correctness: 'off' },
        rules: { 'local/require-top-level-jsdoc': 'error' },
      }),
    )
    writeFileSync(
      tsconfigPath,
      JSON.stringify({
        compilerOptions: {
          noEmit: true,
          skipLibCheck: true,
          strict: true,
          types: [],
          target: 'ESNext',
        },
        files: [sourcePath],
      }),
    )

    const before = spawnSync(process.execPath, [tscPath, '-p', tsconfigPath], {
      encoding: 'utf8',
    })

    expect({
      status: before.status,
      output: before.stdout + before.stderr,
    }).toEqual({
      status: 0,
      output: '',
    })

    const lint = spawnSync(
      process.execPath,
      [oxlintPath, '-c', lintConfigPath, '--fix', '--format=json', sourcePath],
      { encoding: 'utf8' },
    )

    expect(lint.status).toBe(1)
    expect(JSON.parse(lint.stdout)).toMatchObject({
      diagnostics: [
        {
          code: 'local(require-top-level-jsdoc)',
          message:
            'JSDoc comments on top-level declarations must use multiline format.',
        },
      ],
    })
    expect(readFileSync(sourcePath, 'utf8')).toBe(source)

    const after = spawnSync(process.execPath, [tscPath, '-p', tsconfigPath], {
      encoding: 'utf8',
    })

    expect({
      status: after.status,
      output: after.stdout + after.stderr,
    }).toEqual({
      status: 0,
      output: '',
    })
  } finally {
    rmSync(directory, { recursive: true, force: true })
  }
})

it('loads an import fixer plugin and writes a side-effect import', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'oxlint-plugin-kit-fix-'))
  const sourcePath = join(directory, 'source.js')
  const fixturePluginPath = join(directory, 'plugin.mjs')
  const lintConfigPath = join(directory, 'oxlint.json')
  const kitPath = fileURLToPath(new URL('../src/index.ts', import.meta.url))

  try {
    await build({
      config: false,
      entry: { kit: kitPath },
      outDir: directory,
      fixedExtension: true,
      dts: false,
      logLevel: 'silent',
    })
    writeFileSync(sourcePath, "import { register, setup, } from 'pkg'\n")
    writeFileSync(
      fixturePluginPath,
      `
      import { defineTypedRule, removeImportSpecifier } from './kit.mjs'

      const removeBinding = defineTypedRule({
        meta: { fixable: 'code', messages: { remove: 'Remove the binding.' } },
        create({ report, sourceCode }) {
          return {
            ImportDeclaration(node) {
              for (const specifier of node.specifiers) {
                report({
                  node: specifier,
                  messageId: 'remove',
                  fix: fixer => removeImportSpecifier(fixer, sourceCode, specifier),
                })
              }
            },
          }
        },
      })

      export default { meta: { name: 'fixture' }, rules: { 'remove-binding': removeBinding } }
    `,
    )
    writeFileSync(
      lintConfigPath,
      JSON.stringify({
        plugins: [],
        jsPlugins: [{ name: 'fixture-alias', specifier: fixturePluginPath }],
        categories: { correctness: 'off' },
        rules: { 'fixture-alias/remove-binding': 'error' },
      }),
    )

    const args = [oxlintPath, '-c', lintConfigPath, '--format=json', sourcePath]
    const before = spawnSync(process.execPath, args, { encoding: 'utf8' })

    expect({ status: before.status, stderr: before.stderr }).toEqual({
      status: 1,
      stderr: '',
    })
    expect(before.stdout).toMatch(/^\s*\{/u)
    expect(JSON.parse(before.stdout)).toMatchObject({
      diagnostics: [
        {
          code: 'fixture-alias(remove-binding)',
          message: 'Remove the binding.',
        },
        {
          code: 'fixture-alias(remove-binding)',
          message: 'Remove the binding.',
        },
      ],
    })
    const fixArgs = [...args, '--fix']
    const firstPass = spawnSync(process.execPath, fixArgs, {
      encoding: 'utf8',
    })

    expect({ status: firstPass.status, stderr: firstPass.stderr }).toEqual({
      status: 1,
      stderr: '',
    })
    expect(JSON.parse(firstPass.stdout).diagnostics).toHaveLength(1)
    expect(readFileSync(sourcePath, 'utf8')).toMatch(
      /^import \{\s*(?:register|setup)\s*,?\s*\} from 'pkg'\n$/u,
    )

    const fixed = spawnSync(process.execPath, fixArgs, {
      encoding: 'utf8',
    })

    expect({
      status: fixed.status,
      stderr: fixed.stderr,
      output: fixed.stdout,
    }).toMatchObject({ status: 0, stderr: '' })
    expect(readFileSync(sourcePath, 'utf8')).toBe("import 'pkg'\n")
  } finally {
    rmSync(directory, { recursive: true, force: true })
  }
})
