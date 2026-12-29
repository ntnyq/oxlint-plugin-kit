import { spawnSync } from 'node:child_process'
import {
  copyFileSync,
  existsSync,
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

const consumer = process.env['OXLINT_CONSUMER_DIR']
const oxlint = join(consumer ?? root, 'node_modules/oxlint/bin/oxlint')

let directory: string

beforeAll(async () => {
  if (consumer) {
    // Resolve both the packed entry points and Oxlint from the consumer project.
    directory = mkdtempSync(join(consumer, '.package-'))

    return
  }

  // Resolve dependencies from the checkout and all entry points from a fresh build.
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

function getTesterSuite() {
  const guide = readFileSync(join(root, 'docs/rules.md'), 'utf8')
  const example = guide.match(
    /```ts\s+(import \{ defineTypedRuleFromSchema \}.*?)```/su,
  )?.[1]

  expect(example).toBeDefined()

  return `
    ${example}
    import { run, runClassic } from 'oxlint-plugin-kit/vitest-tester'
    import type { RunOptions, TestCases } from 'oxlint-plugin-kit/vitest-tester'

    const cases: TestCases<typeof noDebugger> = {
      valid: [{ code: 'debugger;', options: [false] }],
      invalid: [{ code: 'debugger;', errors: [{ messageId: 'unexpected' }] }],
    }
    const options: RunOptions<typeof noDebugger> = {
      name: 'no-debugger', rule: noDebugger, ...cases,
    }
    run(options)
    runClassic('no-debugger-classic', noDebugger, cases)
  `
}

it('preserves schema tuples and typed assertions across the package entry points', () => {
  expect.hasAssertions()
  writeFileSync(
    join(directory, 'consumer.ts'),
    `
    ${getTesterSuite()}
    import type { RuleTester } from 'oxlint/plugins-dev'
    declare const nativeRule: Parameters<RuleTester['run']>[1]
    runClassic('native', nativeRule, { valid: [], invalid: [] })
    // @ts-expect-error -- The schema expects a boolean.
    runClassic('wrong-option', noDebugger, { valid: [{ code: '', options: [1] }], invalid: [] })
    // @ts-expect-error -- Only declared message IDs are accepted.
    run({ ...options, invalid: [{ code: '', errors: [{ messageId: 'unknown' }] }] })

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

it('runs valid and invalid cases with run and runClassic', () => {
  writeFileSync(join(directory, 'rule.test.ts'), getTesterSuite())
  const report = join(directory, 'report.json')
  const vitest = join(consumer ?? root, 'node_modules/vitest/vitest.mjs')
  const result = spawnSync(
    process.execPath,
    [vitest, 'run', 'rule.test.ts', '--reporter=json', '--outputFile', report],
    { cwd: directory, encoding: 'utf8' },
  )

  const output = existsSync(report) ? readFileSync(report, 'utf8') : ''

  if (result.status !== 0) {
    throw result.error ?? new Error(result.stderr + result.stdout + output)
  }

  expect(JSON.parse(output)).toMatchObject({
    numTotalTests: 4,
    numPassedTests: 4,
  })
})

const modules = join(root, 'node_modules')
const runners = [
  ['node', process.execPath, ['--test']],
  ['bun', 'bun', ['test']],
  ['mocha', process.execPath, [join(modules, 'mocha/bin/mocha.js')]],
  [
    'jest',
    process.execPath,
    [
      '--experimental-vm-modules',
      join(modules, 'jest/bin/jest.js'),
      '--runInBand',
      '--config={"transform":{}}',
    ],
  ],
  [
    'rstest',
    process.execPath,
    [join(modules, '@rstest/core/bin/rstest.js'), 'run'],
  ],
] as const

for (const [runner, command, args] of runners) {
  // The packed consumer only installs Oxlint and Vitest. Bun is a separate runtime.
  const skip =
    (consumer && runner !== 'node')
    || (runner === 'bun' && spawnSync('bun', ['--version']).status !== 0)

  it.skipIf(skip)(`runs both tester APIs under ${runner}`, () => {
    const filename = `./${runner}.test.mjs`
    const report = `${runner}.log`

    writeFileSync(
      join(directory, filename),
      `
      import { appendFileSync } from 'node:fs'
      import { run, runClassic } from 'oxlint-plugin-kit/${runner}-tester'

      const rule = {
        meta: { fixable: 'code', schema: [{ type: 'string' }] },
        create(context) {
          const [mode = 'default'] = context.options
          return {
            DebuggerStatement(node) {
              if (mode === 'off') return
              context.report({ node, message: mode, fix: fixer => fixer.remove(node) })
            },
          }
        },
      }
      function record(label) {
        return () => appendFileSync('${report}', label + '\\n')
      }
      const diagnostic = { code: 'debugger;', output: '' }
      const disabled = {
        options: ['off'],
        valid: ['debugger;', { code: 'debugger', after: record('valid inherit') }],
        invalid: [
          { ...diagnostic, options: ['on'], errors: ['on'], after: record('invalid override') },
          { ...diagnostic, code: 'debugger', options: [], errors: ['default'], after: record('reset') },
        ],
      }
      const enabled = {
        options: ['on'],
        valid: [{ code: 'debugger;', options: ['off'], after: record('valid override') }],
        invalid: [{ ...diagnostic, errors: ['on'], after: record('invalid inherit') }],
      }
      for (const [name, cases] of Object.entries({ disabled, enabled })) {
        run({ name: 'object-' + name, rule, ...cases })
        runClassic('classic-' + name, rule, cases)
      }
    `,
    )
    const result = spawnSync(command, [...args, filename], {
      env: runner === 'bun' ? { ...process.env, CI: 'true' } : process.env,
      cwd: directory,
      encoding: 'utf8',
    })

    if (result.status !== 0) {
      throw result.error ?? new Error(result.stderr + result.stdout)
    }

    const expected = [
      'valid inherit',
      'valid override',
      'invalid inherit',
      'invalid override',
      'reset',
    ]

    expect(
      readFileSync(join(directory, report), 'utf8')
        .trim()
        .split('\n')
        .toSorted(),
    ).toEqual([...expected, ...expected].toSorted())
  })
}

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

it('isolates Vue guide rules across script blocks and files', () => {
  const guide = readFileSync(join(root, 'docs/vue.md'), 'utf8')
  const examples = Array.from(
    guide.matchAll(/```ts\s+(.*?)```/gsu),
    match => match[1],
  )

  for (const [name, filename] of [
    ['checkScript', 'vue-rule.ts'],
    ['checkOptions', 'vue-options.ts'],
    ['checkDefaults', 'vue-defaults.ts'],
  ] as const) {
    const example = examples.find(block =>
      block?.includes(`export const ${name} =`),
    )

    expect(example).toBeDefined()
    writeFileSync(join(directory, filename), String(example))
    checkTypes(filename)
  }

  const plugin = join(directory, 'vue-plugin.mjs')
  const config = join(directory, 'vue.json')
  const code = [
    '<template>{{ ref() }}</template>',
    '<script lang="ts">',
    "import { ref as r } from 'vue'",
    'const count = r(0)',
    '</script>',
    '<script setup lang="ts">',
    'r(1)', // The import alias belongs to the other script block.
    'const value = defineModel<string>()',
    'interface Base { title: string }',
    'interface Named extends Base { subtitle?: string }',
    'type Props = Named & { count?: number }',
    'withDefaults(defineProps<Props>(), { title: "" })',
    "const named = defineModel<number>('count')",
    '</script>',
  ].join('\n')

  const normal = `<script lang="ts">
    import { defineComponent, shallowRef as r } from 'vue'
    const defineModel = () => r(0)
    defineModel()
    export default (defineComponent(() => null, { name: 'Normal' }) as Component) satisfies Component
  </script>`
  const setup = `<script setup>
    import { ref as r } from 'other'
    r(0)
    defineModel()
  </script>`
  const imported = `<script setup lang="ts">
    import type { Props } from './form'
    withDefaults(defineProps<Props<'edit'>>(), { label: '' })
  </script>`

  writeFileSync(
    join(directory, 'form.ts'),
    `
    type Fields = { label?: string; id: number }
    export type Props<T> = T extends 'edit' ? { [K in keyof Fields]-?: Fields[K] } : {}
  `,
  )
  const files = Object.entries({
    'Imported.vue': imported,
    'App.vue': code,
    'Normal.vue': normal,
    'Setup.vue': setup,
    'Template.vue': '<template>{{ defineModel() }}</template>',
  }).map(([filename, contents]) => {
    const path = join(directory, filename)

    writeFileSync(path, contents)

    return path
  })

  writeFileSync(
    plugin,
    `import { checkScript } from './vue-rule.ts'
    import { checkDefaults } from './vue-defaults.ts'
    import { checkOptions } from './vue-options.ts'
    export default { meta: { name: 'fixture' }, rules: { script: checkScript, options: checkOptions, defaults: checkDefaults } }
  `,
  )
  writeFileSync(
    config,
    JSON.stringify({
      plugins: [],
      jsPlugins: [plugin],
      categories: { correctness: 'off' },
      rules: {
        'fixture/script': 'error',
        'fixture/options': 'error',
        'fixture/defaults': 'error',
      },
    }),
  )
  const lint = spawnSync(
    process.execPath,
    [oxlint, '-c', config, '--threads=1', '--format=json', ...files],
    { encoding: 'utf8' },
  )

  expect({ status: lint.status, stderr: lint.stderr }).toEqual({
    status: 1,
    stderr: '',
  })
  const { diagnostics } = JSON.parse(lint.stdout)

  expect(diagnostics).toHaveLength(7)

  for (const [filename, rule, message, offset] of [
    [
      'Imported.vue',
      'defaults',
      'Review the default for this required prop.',
      imported.indexOf('defineProps'),
    ],
    ['App.vue', 'script', 'Review this ref.', code.indexOf('r(0)')],
    ['App.vue', 'script', 'Use a named model.', code.indexOf('defineModel')],
    [
      'App.vue',
      'defaults',
      'Review the default for this required prop.',
      code.indexOf('title: string'),
    ],
    ['Normal.vue', 'script', 'Review this ref.', normal.indexOf('r(0)')],
    [
      'Normal.vue',
      'options',
      'Review component options.',
      normal.indexOf('{ name:'),
    ],
    ['Setup.vue', 'script', 'Use a named model.', setup.indexOf('defineModel')],
  ] as const) {
    expect(diagnostics).toContainEqual(
      expect.objectContaining({
        code: `fixture(${rule})`,
        filename: expect.stringContaining(filename),
        message,
        labels: [
          expect.objectContaining({
            span: expect.objectContaining({ offset }),
          }),
        ],
      }),
    )
  }
})
