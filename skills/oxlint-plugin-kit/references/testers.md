# Running rule tests in six frameworks

Choose the adapter for the project's runner. Each entry supplies `run`, `runClassic`, and the types `RunOptions` and `TestCases`. The adapter registers tests with its own framework, so call it at module scope. Install `oxlint-plugin-kit`, a compatible `oxlint` development dependency, and the selected runner.

## Shared fixture

Save this file as `cases.mjs`. Place **one** of the test files below beside it. The examples use ESM JavaScript so they work without a TypeScript transform. For typed fixture declarations, see [option inference](./options.md).

```js fixture
import { defineTypedRuleFromSchema } from 'oxlint-plugin-kit'

export const rule = defineTypedRuleFromSchema({
  meta: {
    schema: [{ type: 'boolean' }],
    defaultOptions: [true],
    fixable: 'code',
    messages: { decimal: 'Use decimal notation.' },
  },
  create({ options, sourceCode, report }) {
    return {
      Literal(node) {
        if (!options[0] || typeof node.value !== 'number') return
        if (!/^0x[0-9a-f]+$/iu.test(sourceCode.getText(node))) return
        if (!Number.isSafeInteger(node.value)) return
        report({
          node,
          messageId: 'decimal',
          fix(fixer) {
            const decimal = String(node.value)
            const receiver =
              node.parent.type === 'MemberExpression'
              && node.parent.object === node
            return fixer.replaceText(
              node,
              receiver ? '(' + decimal + ')' : decimal,
            )
          },
        })
      },
    }
  },
})

export const cases = {
  options: [false],
  valid: ['use(0xff)', { code: 'use(255)', options: [true] }],
  invalid: [
    {
      code: 'use(0xff)',
      options: [],
      errors: [{ messageId: 'decimal', line: 1, column: 4 }],
      output: 'use(255)',
    },
    {
      code: '0xff.toString()',
      options: [true],
      errors: [{ messageId: 'decimal' }],
      output: '(255).toString()',
    },
    {
      filename: 'value.ts',
      code: 'const value: number = 0x10',
      options: [true],
      errors: [{ messageId: 'decimal' }],
      output: 'const value: number = 16',
    },
  ],
}
```

The first valid case inherits `[false]`. The first invalid case supplies `[]`, restoring the rule's default of `true`. The second invalid case checks that a decimal member receiver stays syntactically valid. The third sets a TypeScript filename and explicitly enables the rule. Each adapter below runs these five cases.

## Vitest

Save as `vitest.test.mjs`. Run `pnpm exec vitest run vitest.test.mjs` with Vitest 4 or 5. The object form collects the rule, suite name, configuration, and cases in one place.

```js
import { run } from 'oxlint-plugin-kit/vitest-tester'
import { cases, rule } from './cases.mjs'

run({ name: 'decimal-literals', rule, ...cases })
```

## Node.js

Save as `node.test.mjs`. Run `node --test node.test.mjs`. The built-in runner needs no additional test framework. Use the positional form when migrating an existing RuleTester suite.

```js
import { runClassic } from 'oxlint-plugin-kit/node-tester'
import { cases, rule } from './cases.mjs'

runClassic('decimal-literals', rule, cases)
```

## Bun

Save as `bun.test.mjs`. Run `bun test ./bun.test.mjs`. The adapter uses `bun:test`. Keep focused cases out of CI suites.

```js
import { run } from 'oxlint-plugin-kit/bun-tester'
import { cases, rule } from './cases.mjs'

run({ name: 'decimal-literals', rule, ...cases })
```

## Mocha

Save as `mocha.test.mjs`. Run `pnpm exec mocha --ui bdd mocha.test.mjs` with Mocha 11 or 12. Select the BDD interface so the suite has `describe` and `it`.

```js
import { runClassic } from 'oxlint-plugin-kit/mocha-tester'
import { cases, rule } from './cases.mjs'

runClassic('decimal-literals', rule, cases)
```

## Jest

Save as `jest.test.mjs`. Install matching versions of `jest` and `@jest/globals` from major version 30. This command runs the ESM example from the project root with transforms disabled for this invocation.

```sh
node --experimental-vm-modules node_modules/jest/bin/jest.js --runInBand --config='{"transform":{}}' --runTestsByPath jest.test.mjs
```

```js
import { run } from 'oxlint-plugin-kit/jest-tester'
import { cases, rule } from './cases.mjs'

run({ name: 'decimal-literals', rule, ...cases })
```

## Rstest

Save as `rstest.test.mjs`. Run `pnpm exec rstest run rstest.test.mjs` with `@rstest/core` 1. The adapter supplies the Rstest hooks directly.

```js
import { runClassic } from 'oxlint-plugin-kit/rstest-tester'
import { cases, rule } from './cases.mjs'

runClassic('decimal-literals', rule, cases)
```

## Adapt a suite

| Concern                       | Object form                             | Positional form                         |
| ----------------------------- | --------------------------------------- | --------------------------------------- |
| Registration                  | `run({ name, rule, ...cases, config })` | `runClassic(name, rule, cases, config)` |
| Shared rule options           | `options` beside `valid` and `invalid`  | `cases.options`                         |
| Parser settings               | `config.languageOptions`                | Fourth argument's `languageOptions`     |
| Extracted TypeScript fixtures | `RunOptions<typeof rule>`               | `TestCases<typeof rule>`                |

A case's own options replace the suite tuple before rule defaults apply. Use `errors: [{ messageId, data }]` to check rendered diagnostics, `output` for exact automatic edits, and `output: null` for a diagnostic without an edit. See [suggestion assertions](./rules.md) for separate suggestion output and [safe fixes](./fixes.md) for comment preservation.

## Share typed cases across registration styles

All six adapters export the same four names. This standalone example uses Node.js. To run it with another framework, change both import paths to the adapter shown above and use that runner's TypeScript setup. Keep runtime imports in the runner's test file. Type-only imports disappear at runtime.

When migrating a suite, move one group at a time. Here the positional suite retains the original JavaScript cases and the object suite adds TypeScript cases. Each input runs once.

```ts adapters
import { defineTypedRule } from 'oxlint-plugin-kit'
import { run, runClassic } from 'oxlint-plugin-kit/node-tester'
import type { RunOptions, TestCases } from 'oxlint-plugin-kit/node-tester'

const rule = defineTypedRule({
  meta: { messages: { debug: 'Remove the debugger statement.' } },
  create({ report }) {
    return {
      DebuggerStatement(node) {
        report({ node, messageId: 'debug' })
      },
    }
  },
})

const js = {
  valid: ['start()'],
  invalid: [
    { code: 'debugger', errors: [{ messageId: 'debug', line: 1, column: 0 }] },
  ],
} satisfies TestCases<typeof rule>

const ts: RunOptions<typeof rule> = {
  name: 'no-debug-ts',
  rule,
  valid: [{ filename: 'app.ts', code: 'const debug: boolean = true' }],
  invalid: [
    {
      filename: 'app.ts',
      code: 'function start(): void { debugger }',
      errors: [{ messageId: 'debug', line: 1, column: 25 }],
    },
  ],
}

runClassic('no-debug-js', rule, js)
run(ts)
```
