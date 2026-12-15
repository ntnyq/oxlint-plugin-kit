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
