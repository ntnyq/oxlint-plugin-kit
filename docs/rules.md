# Writing rules

## `defineTypedRule`

`defineTypedRule` accepts an Oxlint rule definition with `create` or `createOnce` and returns that rule with its option and message ID types preserved.

| Call                                        | Options type                  | Message ID type               |
| ------------------------------------------- | ----------------------------- | ----------------------------- |
| `defineTypedRule(rule)`                     | `OxlintRuleOptions`           | Inferred from `meta.messages` |
| `defineTypedRule<Options, MessageId>(rule)` | Explicit option list or tuple | Explicit string type          |
| `defineTypedRule<Options>()(rule)`          | Explicit option list or tuple | Inferred from `meta.messages` |

Required options tuple entries need values in `meta.defaultOptions`, and nonempty defaults need a `meta.schema`. Oxlint applies defaults and validates user options against that schema. Read file-specific values such as `context.options` and `context.sourceCode` in `create`, a `createOnce` hook, or a visitor.

The direct and curried forms infer interpolation keys from literal messages. A message like `'Unexpected {{ name }}.'` requires `data: { name: ... }` when reported by ID, including in suggestions. Rules using explicit message IDs or widened strings keep Oxlint's usual `data` type.

```ts
import { defineTypedRule } from 'oxlint-plugin-kit'

type Options = readonly [{ enabled: boolean }]
type MessageId = 'unexpectedDebugger'

export const noDebugger = defineTypedRule<Options, MessageId>({
  meta: {
    schema: [
      {
        type: 'object',
        properties: {
          enabled: {
            type: 'boolean',
          },
        },
      },
    ],
    defaultOptions: [
      {
        enabled: true,
      },
    ],
    messages: {
      unexpectedDebugger: 'Unexpected debugger statement.',
    },
  },
  create(context) {
    return {
      DebuggerStatement(node) {
        if (context.options[0].enabled) {
          context.report({
            node,
            messageId: 'unexpectedDebugger',
          })
        }
      },
    }
  },
})
```

## `defineTypedRuleFromSchema(rule)`

Infers `context.options` and Vitest test options from a literal positional `meta.schema` array. Supply a default for each option. Object properties listed in `required` become required fields. The helper supports primitives, primitive enums, objects with declared properties, and arrays with a single item schema. Use an explicit options tuple with `defineTypedRule` for schemas that use references, composition keywords, or tuple-valued `items`. Oxlint still performs runtime validation for constraints such as numeric limits and regular expression patterns.

```ts
import { defineTypedRuleFromSchema } from 'oxlint-plugin-kit'

export const noDebugger = defineTypedRuleFromSchema({
  meta: {
    schema: [
      {
        type: 'boolean',
      },
    ],
    defaultOptions: [true],
    messages: {
      unexpected: 'Unexpected {{ statement }}.',
    },
  },
  create(context) {
    const [enabled] = context.options
    return {
      DebuggerStatement(node) {
        if (enabled) {
          context.report({
            node,
            messageId: 'unexpected',
            data: {
              statement: 'debugger',
            },
          })
        }
      },
    }
  },
})
```

## Rule types

| Type                              | Meaning                                                                                                                                                                    |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `OxlintRuleOptions`               | The readonly form of Oxlint's standard option list.                                                                                                                        |
| `TypedRule<Options, MessageId>`   | An Oxlint rule carrying its option list and message ID types. It uses `undefined` for the options type when the rule uses Oxlint's standard list.                          |
| `RuleContext<Options, MessageId>` | An Oxlint context whose `options` are deeply readonly and reflect the applied defaults. Its `report(diagnostic)` accepts a `RuleDiagnostic<MessageId>` and returns `void`. |
| `RuleDiagnostic<MessageId>`       | A diagnostic that accepts a typed `messageId` or an inline `message`. Suggestion message IDs use the same type.                                                            |
| `RuleOptionsOf<Definition>`       | Extracts the option list or tuple from a typed rule and falls back to `OxlintRuleOptions` for plain rules.                                                                 |
| `RuleMessageIdOf<Definition>`     | Extracts the message IDs from a typed rule and falls back to `string` for plain rules.                                                                                     |
