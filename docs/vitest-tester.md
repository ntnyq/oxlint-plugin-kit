# Testing rules with Vitest

Install `oxlint` (`^1.94.0`) and a supported Vitest version (`^4.0.0 || ^5.0.0`) as dev dependencies to use the `oxlint-plugin-kit/vitest-tester` entry. It connects Oxlint's built-in `RuleTester` to Vitest without requiring `globals: true`. Test cases use Oxlint's `valid` and `invalid` formats, including `errors`, `output`, and expected suggestions. [Oxlint RuleTester](https://oxc.rs/docs/guide/usage/linter/writing-js-plugins#writing-tests-for-custom-rules)

Both `run` and `runClassic` accept rules created by the kit and native rules accepted by the installed Oxlint `RuleTester`. For typed rules, `TestCases<typeof rule>` and `RunOptions<typeof rule>` preserve the rule's options and message IDs.

## `run(options)`

Registers a suite with Vitest from a `RunOptions<Definition>` object and returns `void`.

```ts
import { run } from 'oxlint-plugin-kit/vitest-tester'
import { noDebugger } from './no-debugger'

run({
  name: 'no-debugger',
  rule: noDebugger,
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

## Test types

| Type                     | Fields                                                                                                                                                         |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `TestCases<Definition>`  | `valid` holds source strings or test case objects expected to pass. `invalid` holds case objects with expected diagnostics and optional fix output.            |
| `RunOptions<Definition>` | Extends `TestCases` with a suite `name`, the `rule` under test, and optional `config` for Oxlint tester settings such as `languageOptions.parserOptions.lang`. |

Both forms infer case option overrides and diagnostic and suggestion message IDs from typed rules. Required object options support partial overrides because Oxlint merges them with defaults. Supply complete values for optional options, optional object fields, array values, and union-typed values. Plain Oxlint rules use the native case types. For separately declared fixtures, use `TestCases<typeof rule>` or `RunOptions<typeof rule>` from the Vitest entry.

For each expected diagnostic, specify either `message` or `messageId`. Each expected suggestion needs `output` and either `desc` or `messageId`. Use `messageId` alone to check the ID, or add `data` with the template's interpolation keys to check the rendered text too. Only assertions using `messageId` accept `data`.

The [CLI integration test](https://github.com/ntnyq/oxlint-plugin-kit/blob/main/tests/oxlint.integration.test.ts) shows how to load a plugin through `jsPlugins`, enable a rule under a plugin alias, and assert the diagnostic and the file written by `oxlint --fix`.
