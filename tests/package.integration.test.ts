import { spawnSync } from 'node:child_process'
import {
  copyFileSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { join } from 'node:path'
import { build } from 'tsdown'
import { afterAll, beforeAll, expect, it } from 'vitest'

const root = join(import.meta.dirname, '..')
const tsc = join(root, 'node_modules/typescript/bin/tsc')
const oxlint = join(root, 'node_modules/oxlint/bin/oxlint')
let directory: string

beforeAll(async () => {
  // Resolve dependencies from the checkout and both entry points from a fresh build.
  directory = mkdtempSync(join(import.meta.dirname, '.package-'))
  copyFileSync(join(root, 'package.json'), join(directory, 'package.json'))
  await build({ outDir: join(directory, 'dist'), logLevel: 'silent' })
})

afterAll(() => {
  rmSync(directory, { recursive: true, force: true })
})

function checkTypes(filename: string) {
  const config = join(directory, 'tsconfig.json')

  writeFileSync(
    config,
    JSON.stringify({
      compilerOptions: {
        module: 'NodeNext',
        target: 'ESNext',
        jsx: 'preserve',
        noEmit: true,
        skipLibCheck: true,
        strict: true,
        types: [],
      },
      files: [filename],
    }),
  )
  const result = spawnSync(process.execPath, [tsc, '-p', config], {
    encoding: 'utf8',
  })

  expect({
    status: result.status,
    output: result.stdout + result.stderr,
  }).toEqual({
    status: 0,
    output: '',
  })
}

it('preserves schema tuples and typed assertions across the package entry points', () => {
  const guide = readFileSync(join(root, 'docs/rules.md'), 'utf8')
  const example = guide.match(
    /```ts\s+(import \{ defineTypedRuleFromSchema \}.*?)```/su,
  )?.[1]

  expect(example).toBeDefined()
  writeFileSync(
    join(directory, 'consumer.ts'),
    `
    ${example}
    import type { TestCases } from 'oxlint-plugin-kit/vitest-tester'
    type Errors = TestCases<typeof noDebugger>['invalid'][number]['errors']
    const valid: Errors = [{ messageId: 'unexpected' }]
    // @ts-expect-error -- The message and its ID are mutually exclusive.
    const duplicate: Errors = [{ message: 'Unexpected.', messageId: 'unexpected' }]
    // @ts-expect-error -- A suggestion also needs a description or message ID.
    const incomplete: Errors = [{ messageId: 'unexpected', suggestions: [{ output: '' }] }]
  `,
  )
  checkTypes('consumer.ts')
})

it('keeps simultaneous TSX fixes parseable and preserves suppressed imports', () => {
  const source = join(directory, 'source.tsx')
  const plugin = join(directory, 'plugin.mjs')
  const config = join(directory, 'oxlint.json')
  const suppressed =
    "import {\n  // @ts-expect-error\n  missing,\n  value,\n} from './values.js'"

  writeFileSync(
    join(directory, 'values.ts'),
    'export default 1; export const target = 2, value = 3',
  )
  writeFileSync(
    source,
    [
      "import keep,{target}from './values.js'",
      suppressed,
      'const fn = <A, B, C>() => 1',
    ].join('\n'),
  )
  writeFileSync(
    plugin,
    `
    import { removeImportSpecifier, removeCommaSeparatedItem } from 'oxlint-plugin-kit'
    const rule = {
      meta: { fixable: 'code' },
      create({ report, sourceCode }) {
        return {
          ImportSpecifier(node) {
            if (node.local.name !== 'value') {
              report({ node, message: 'Remove binding.',
                fix: fixer => removeImportSpecifier(fixer, sourceCode, node) })
            }
          },
          TSTypeParameterDeclaration({ params }) {
            for (const node of params) {
              if (node.name.name !== 'C') {
                report({ node, message: 'Remove parameter.',
                  fix: fixer => removeCommaSeparatedItem(fixer, sourceCode, node, params) })
              }
            }
          },
        }
      },
    }
    export default { meta: { name: 'fixture' }, rules: { remove: rule } }
  `,
  )
  writeFileSync(
    config,
    JSON.stringify({
      plugins: [],
      jsPlugins: [plugin],
      categories: { correctness: 'off' },
      rules: { 'fixture/remove': 'error' },
    }),
  )

  checkTypes('source.tsx')
  const args = [oxlint, '-c', config, '--fix', '--format=json', source]

  for (let pass = 0; pass < 2; pass++) {
    const lint = spawnSync(process.execPath, args, { encoding: 'utf8' })

    expect({ status: lint.status, stderr: lint.stderr }).toEqual({
      status: 1,
      stderr: '',
    })
    expect(JSON.parse(lint.stdout).diagnostics).toMatchObject([
      { code: 'fixture(remove)', message: 'Remove binding.' },
      { code: 'fixture(remove)', message: 'Remove parameter.' },
    ])
    expect(readFileSync(source, 'utf8')).toBe(
      [
        "import keep from './values.js'",
        suppressed,
        'const fn = < B, C>() => 1',
      ].join('\n'),
    )
    checkTypes('source.tsx')
  }
})
