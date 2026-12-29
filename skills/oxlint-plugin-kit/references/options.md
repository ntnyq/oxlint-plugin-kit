# Option inference and test overrides

## Derive an option tuple from a schema

Use a positional schema when the schema describes all the option types. Preserve the literal tuple with `as const` if it lives outside the rule. A required property in the schema is present on the effective options. A property omitted from `required` can be undefined.

This rule limits string literal length and allows an exception list. Its first option is an object. The second switches the rule on or off.

```ts
import { defineTypedRuleFromSchema } from 'oxlint-plugin-kit'
import type { RuleOptionsOf } from 'oxlint-plugin-kit'
import { run } from 'oxlint-plugin-kit/node-tester'
import type { RunOptions, TestCases } from 'oxlint-plugin-kit/node-tester'

const schema = [
  {
    type: 'object',
    properties: {
      limit: { type: 'integer', minimum: 1 },
      allow: { type: 'array', items: { type: 'string' } },
      label: { type: 'string' },
    },
    required: ['limit', 'allow'],
    additionalProperties: false,
  },
  { type: 'string', enum: ['check', 'skip'] },
] as const

const rule = defineTypedRuleFromSchema({
  meta: {
    schema,
    defaultOptions: [{ limit: 4, allow: ['ready'] }, 'check'],
    messages: { long: '{{ label }} exceeds {{ limit }} characters.' },
  },
  create({ options, report }) {
    const [config, mode] = options
    return {
      Literal(node) {
        if (mode === 'skip' || typeof node.value !== 'string') return
        if (
          node.value.length <= config.limit
          || config.allow.includes(node.value)
        )
          return
        report({
          node,
          messageId: 'long',
          data: { label: config.label ?? 'String', limit: config.limit },
        })
      },
    }
  },
})

type Options = RuleOptionsOf<typeof rule>
const mode = 'skip' satisfies Options[1]
const cases = {
  options: [{ limit: 2 }, mode],
  valid: [
    "use('lengthy')",
    { code: "use('ready')", options: [{ limit: 2 }] },
    { code: "use('abcd')", options: [] },
  ],
  invalid: [
    {
      code: "use('abc')",
      options: [{ limit: 2, label: 'Name' }],
      errors: [{ messageId: 'long', data: { label: 'Name', limit: 2 } }],
    },
    {
      code: "use('ready')",
      options: [{ allow: [] }],
      errors: [{ messageId: 'long', data: { label: 'String', limit: 4 } }],
    },
  ],
} satisfies TestCases<typeof rule>

const suite: RunOptions<typeof rule> = { name: 'short-strings', rule, ...cases }
run(suite)
```

## Predict the effective options

| Case options      | Effective behavior                                                     |
| ----------------- | ---------------------------------------------------------------------- |
| Omitted           | Inherit the suite's `skip` mode.                                       |
| `[]`              | Apply only the rule defaults, including `limit: 4` and `'check'`.      |
| `[{ limit: 2 }]`  | Replace the suite tuple, then inherit the default allow list and mode. |
| `[{ allow: [] }]` | Clear the default list, retaining the default limit and mode.          |

Inside the rule, `mode` is `'check' | 'skip'`, `config.allow` is a readonly string array, and `config.label` is `string | undefined`. Use `RuleOptionsOf` for the rule's option contract. Use `TestCases` for overrides, which can omit positions and partially override required defaulted objects. Supply complete arrays, union values, and optional fields when overriding them.

## When to declare the tuple yourself

Supply one default per position for schema inference. Use [an explicit tuple](./rules.md) for schemas containing references, composition keywords, or tuple-valued `items`. With an explicit tuple, required positions still need defaults. Empty or entirely optional tuples can omit them. Keep runtime validation for constraints such as `minimum`, which TypeScript represents as a number.

Run a type check alongside the test suite. Changing `mode` to `'disabled'` or passing `allow: [1]` should fail type checking even before Oxlint runs.
