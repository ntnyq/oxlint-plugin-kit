# Testing Oxlint rules

Install `oxlint` (`^1.94.0`) as a dev dependency and choose the entry for your test runner. Each entry imports its own `describe` and `it`. You can switch runners by changing the import path in the example below.

| Runner  | Entry                             | Additional dev dependencies             |
| ------- | --------------------------------- | --------------------------------------- |
| Vitest  | `oxlint-plugin-kit/vitest-tester` | `vitest` 4 or 5                         |
| Node.js | `oxlint-plugin-kit/node-tester`   | Built in (`node --test`)                |
| Bun     | `oxlint-plugin-kit/bun-tester`    | Built in (`bun test`)                   |
| Mocha   | `oxlint-plugin-kit/mocha-tester`  | `mocha` 11 or 12 with the BDD interface |
| Jest    | `oxlint-plugin-kit/jest-tester`   | `jest` and `@jest/globals` 30           |
| Rstest  | `oxlint-plugin-kit/rstest-tester` | `@rstest/core` 1                        |

For Jest, use ESM tests. For example, run a `.test.mjs` file with `node --experimental-vm-modules node_modules/jest/bin/jest.js`.

Test cases use Oxlint's `valid` and `invalid` formats, including `errors`, `output`, and expected suggestions. [Oxlint RuleTester](https://oxc.rs/docs/guide/usage/linter/writing-js-plugins#writing-tests-for-custom-rules)

Both `run` and `runClassic` accept rules created by the kit and native rules accepted by the installed Oxlint `RuleTester`. For typed rules, `TestCases<typeof rule>` and `RunOptions<typeof rule>` preserve the rule's options and message IDs.

## `run(options)`

Registers a suite from a `RunOptions<Definition>` object and returns `void`.

Set `options` to share rule options across valid and invalid cases, including source strings. A case's own `options` replaces the entire suite option list. Use `options: []` to apply only the rule's defaults.

```ts
import { run } from 'oxlint-plugin-kit/vitest-tester'
import { noDebugger } from './no-debugger'

run({
  name: 'no-debugger',
  rule: noDebugger,
  options: [{ enabled: true }],
  valid: [
    'const count = 1',
    {
      code: 'debugger;',
      options: [
        {
          enabled: false,
        },
      ],
    },
  ],
  invalid: [
    {
      code: 'debugger',
      errors: [
        {
          messageId: 'unexpectedDebugger',
        },
      ],
    },
  ],
})
```

## `runClassic(name, rule, tests, config?)`

Registers the same suite using positional arguments and returns `void`. Pass the suite name, the Oxlint rule, the `TestCases<Definition>` object, and an optional `RuleTester.Config | null`.

Pass shared rule `options` alongside `valid` and `invalid` in the third argument. Individual cases override them just as in `run`.

```ts
import { runClassic } from 'oxlint-plugin-kit/vitest-tester'
import { noDebugger } from './no-debugger'

runClassic('no-debugger', noDebugger, {
  options: [{ enabled: false }],
  valid: ['debugger;'],
  invalid: [{ code: 'debugger;', options: [{ enabled: true }], errors: 1 }],
})
```

## Test types

| Type                     | Fields                                                                                                                                                                                               |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `TestCases<Definition>`  | Optional `options` supplies shared rule options. `valid` holds source strings or test case objects expected to pass. `invalid` holds case objects with expected diagnostics and optional fix output. |
| `RunOptions<Definition>` | Extends `TestCases` with a suite `name`, the `rule` under test, and optional tester `config`.                                                                                                        |

Both forms infer case option overrides and diagnostic and suggestion message IDs from typed rules. Required object options support partial overrides because Oxlint merges them with defaults. Supply complete values for optional options, optional object fields, array values, and union-typed values. Plain Oxlint rules use the native case types. For separately declared fixtures, use `TestCases<typeof rule>` or `RunOptions<typeof rule>` from the selected entry.

For each expected diagnostic, specify either `message` or `messageId`. Each expected suggestion needs `output` and either `desc` or `messageId`. Use `messageId` alone to check the ID, or add `data` with the template's interpolation keys to check the rendered text too. Only assertions using `messageId` accept `data`.

The [CLI integration test](https://github.com/ntnyq/oxlint-plugin-kit/blob/main/tests/oxlint.integration.test.ts) shows how to load a plugin through `jsPlugins`, enable a rule under a plugin alias, and assert the diagnostic and the file written by `oxlint --fix`.
