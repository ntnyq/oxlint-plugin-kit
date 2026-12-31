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

it('matches Oxlint suppression for blanket, named and line directives', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'oxlint-plugin-kit-directives-'))
  const sourcePath = join(directory, 'source.js')
  const pluginPath = join(directory, 'plugin.mjs')
  const configPath = join(directory, 'oxlint.json')

  try {
    await build({
      config: false,
      entry: {
        kit: fileURLToPath(new URL('../src/index.ts', import.meta.url)),
      },
      outDir: directory,
      fixedExtension: true,
      dts: false,
      logLevel: 'silent',
    })
    writeFileSync(
      sourcePath,
      [
        'debugger',
        '/* oxlint-disable */',
        '/* oxlint-enable demo/check */',
        'debugger',
        '/* oxlint-enable */',
        'debugger // eslint-disable-line demo/check',
        '// oxlint-disable-next-line other, demo/check -- reason',
        'debugger',
        '/* eslint-disable demo/check */',
        '/* eslint-enable */',
        'debugger',
        '/* eslint-enable demo/check */',
        'debugger',
        'debugger; /* oxlint-disable-line demo/check */ debugger;',
        'debugger; /* eslint-disable-next-line demo/check */ debugger;',
        'debugger;',
        '/* oxlint-disable-next-line demo/check',
        ' */ debugger;',
        'debugger;',
        '/* oxlint-disable-line demo/check */ debugger;',
      ].join('\n'),
    )
    writeFileSync(
      pluginPath,
      `
      import { isRuleDisabledAt } from './kit.mjs'
      import { writeFileSync } from 'node:fs'
      export default { meta: { name: 'demo' }, rules: { check: {
        create({ report, sourceCode }) {
          const visible = []
          let index = 0
          return {
            DebuggerStatement(node) {
              index++
              if (!isRuleDisabledAt(sourceCode, node, 'demo/check')) visible.push(index)
              report({ node, message: String(index) })
            },
            'Program:exit'() {
              writeFileSync(new URL('./visible.json', import.meta.url), JSON.stringify(visible))
            },
          }
        },
      } } }
    `,
    )
    writeFileSync(
      configPath,
      JSON.stringify({
        plugins: [],
        jsPlugins: [pluginPath],
        categories: { correctness: 'off' },
        rules: { 'demo/check': 'error' },
      }),
    )
    const result = spawnSync(
      process.execPath,
      [oxlintPath, '-c', configPath, '--format=json', sourcePath],
      { encoding: 'utf8' },
    )
    const visible = JSON.parse(result.stdout).diagnostics.map(
      ({ message }: { message: string }) => Number(message),
    )

    expect(visible).toEqual([1, 6, 8, 9, 14])
    expect(
      JSON.parse(readFileSync(join(directory, 'visible.json'), 'utf8')),
    ).toEqual(visible)
  } finally {
    rmSync(directory, { recursive: true, force: true })
  }
})

it.each([
  { strategy: 'shared', reports: 2, remaining: 1, status: 1 },
  { strategy: 'first-only', reports: 2, remaining: 1, status: 1 },
  { strategy: 'group', reports: 1, remaining: 0, status: 0 },
  { strategy: 'independent', reports: 2, remaining: 0, status: 0 },
])(
  'checks $strategy fixes on the first pass and rerun with a disabled statement',
  async ({ strategy, reports, remaining, status }) => {
    const directory = mkdtempSync(join(tmpdir(), 'kit-shared-edit-'))
    const sourcePath = join(directory, 'source.js')
    const pluginPath = join(directory, 'plugin.mjs')
    const configPath = join(directory, 'oxlint.json')

    try {
      await build({
        config: false,
        entry: {
          kit: fileURLToPath(new URL('../src/index.ts', import.meta.url)),
        },
        outDir: directory,
        fixedExtension: true,
        dts: false,
        logLevel: 'silent',
      })
      writeFileSync(
        sourcePath,
        'debugger;\ndebugger; // oxlint-disable-line demo/remove\ndebugger;\n',
      )
      writeFileSync(
        pluginPath,
        `
      import { createSharedFix, isRuleDisabledAt, mergeFixes } from './kit.mjs'
      export default { meta: { name: 'demo' }, rules: { remove: {
        meta: { fixable: 'code' },
        create({ report, sourceCode }) {
          return {
            Program({ body }) {
              const targets = body.filter(node => node.type === 'DebuggerStatement'
                && !isRuleDisabledAt(sourceCode, node, 'demo/remove'))
              const strategy = '${strategy}'
              const first = targets[0]
              if (!first) return

              if (strategy === 'independent') {
                for (const node of targets) {
                  report({ node, message: 'Remove debugger.', fix: fixer => fixer.remove(node) })
                }
                return
              }

              const removeAll = fixer => mergeFixes(sourceCode, targets.map(node => fixer.remove(node)))
              if (strategy === 'group') {
                report({ node: first, message: 'Remove debugger statements.', fix: removeAll })
                return
              }

              let computed = false
              const fix = createSharedFix(fixer => {
                if (computed) throw new Error('Repeated fix computation')
                computed = true
                return removeAll(fixer)
              })
              for (const node of targets) {
                const diagnostic = { node, message: 'Remove debugger.' }
                if (strategy === 'shared' || node === first) diagnostic.fix = fix
                report(diagnostic)
              }
            },
          }
        },
      } } }
    `,
      )
      writeFileSync(
        configPath,
        JSON.stringify({
          plugins: [],
          jsPlugins: [pluginPath],
          categories: { correctness: 'off' },
          rules: { 'demo/remove': 'error' },
        }),
      )

      const args = [oxlintPath, '-c', configPath, '--format=json', sourcePath]
      const before = spawnSync(process.execPath, args, { encoding: 'utf8' })

      expect(before.status).toBe(1)
      expect(JSON.parse(before.stdout).diagnostics).toHaveLength(reports)

      const fixed = spawnSync(process.execPath, [...args, '--fix'], {
        encoding: 'utf8',
      })
      const expected = '\ndebugger; // oxlint-disable-line demo/remove\n\n'

      expect(fixed.stderr).toBe('')
      expect(fixed.status).toBe(status)
      expect(JSON.parse(fixed.stdout).diagnostics).toHaveLength(remaining)
      expect(readFileSync(sourcePath, 'utf8')).toBe(expected)

      const again = spawnSync(process.execPath, [...args, '--fix'], {
        encoding: 'utf8',
      })

      expect(again.status).toBe(0)
      expect(JSON.parse(again.stdout).diagnostics).toEqual([])
      expect(readFileSync(sourcePath, 'utf8')).toBe(expected)
    } finally {
      rmSync(directory, { recursive: true, force: true })
    }
  },
)
