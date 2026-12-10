# Testing rules with Vitest

Install `oxlint` and a supported Vitest version (`^4.0.0 || ^5.0.0`) as dev dependencies to use the `oxlint-plugin-kit/vitest-tester` entry. It connects Oxlint's built-in `RuleTester` to Vitest without requiring `globals: true`. Test cases use Oxlint's `valid` and `invalid` formats, including `errors`, `output`, and expected suggestions. [Oxlint RuleTester](https://oxc.rs/docs/guide/usage/linter/writing-js-plugins#writing-tests-for-custom-rules)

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

An expected diagnostic or suggestion can use `messageId` alone to check its ID. To assert the rendered message too, supply `data` with the keys required by the corresponding literal template.

The [CLI integration test](../tests/oxlint.integration.test.ts) shows how to load a plugin through `jsPlugins`, enable a rule under a plugin alias, and assert the diagnostic and the file written by `oxlint --fix`.
