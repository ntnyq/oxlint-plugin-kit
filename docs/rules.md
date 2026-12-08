# Writing rules

## `defineTypedRule`

`defineTypedRule` accepts an Oxlint rule definition with `create` or `createOnce` and returns that rule with its option and message ID types preserved.

| Call                                        | Options type                  | Message ID type               |
| ------------------------------------------- | ----------------------------- | ----------------------------- |
| `defineTypedRule(rule)`                     | `OxlintRuleOptions`           | Inferred from `meta.messages` |
| `defineTypedRule<Options, MessageId>(rule)` | Explicit option list or tuple | Explicit string type          |
| `defineTypedRule<Options>()(rule)`          | Explicit option list or tuple | Inferred from `meta.messages` |

Required options tuple entries need values in `meta.defaultOptions`, and nonempty defaults need a `meta.schema`. Oxlint applies defaults and validates user options against that schema. Read file-specific values such as `context.options` and `context.sourceCode` in `create`, a `createOnce` hook, or a visitor.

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

## Rule types

| Type                              | Meaning                                                                                                                                                                    |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `OxlintRuleOptions`               | The readonly form of Oxlint's standard option list.                                                                                                                        |
| `TypedRule<Options, MessageId>`   | An Oxlint rule carrying its option list and message ID types. It uses `undefined` for the options type when the rule uses Oxlint's standard list.                          |
| `RuleContext<Options, MessageId>` | An Oxlint context whose `options` are deeply readonly and reflect the applied defaults. Its `report(diagnostic)` accepts a `RuleDiagnostic<MessageId>` and returns `void`. |
| `RuleDiagnostic<MessageId>`       | A diagnostic that accepts a typed `messageId` or an inline `message`. Suggestion message IDs use the same type.                                                            |
| `RuleOptionsOf<Definition>`       | Extracts the option list or tuple from a typed rule and falls back to `OxlintRuleOptions` for plain rules.                                                                 |
| `RuleMessageIdOf<Definition>`     | Extracts the message IDs from a typed rule and falls back to `string` for plain rules.                                                                                     |
