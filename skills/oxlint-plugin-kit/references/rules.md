# Typed rule definitions

## Choose the factory

| Input you already have                                  | Definition                                     | What TypeScript checks                                                         |
| ------------------------------------------------------- | ---------------------------------------------- | ------------------------------------------------------------------------------ |
| A rule with literal messages and no custom option types | `defineTypedRule({ ... })`                     | Message IDs and interpolation keys                                             |
| An options tuple and literal messages                   | `defineTypedRule<Options>()({ ... })`          | Tuple positions, message IDs, and interpolation keys                           |
| An options tuple and a shared message ID union          | `defineTypedRule<Options, MessageId>({ ... })` | The supplied options and IDs. Interpolation data uses the host's broader type. |
| A supported positional JSON schema                      | [defineTypedRuleFromSchema](./options.md)      | Option types inferred from the schema, defaults, and literal message IDs       |

Choose the direct form for a simple [import check](./oxlint.md). Use the curried form below when the project already defines an options tuple. Keep `meta.messages` inline or declare it with `as const`. Widening a template to `string` loses its interpolation keys.

## Report a violation and offer a suggestion

This rule lets a user choose whether to replace a debugger statement with an empty statement. A replacement preserves the body of a single-statement `if`. The suggestion requires `meta.hasSuggestions`. A rule that also provides automatic edits needs [meta.fixable](./fixes.md).

```ts
import { defineTypedRule } from 'oxlint-plugin-kit'
import type { RuleMessageIdOf } from 'oxlint-plugin-kit'
import { run } from 'oxlint-plugin-kit/node-tester'

type Options = readonly [{ suggestRemoval: boolean }]
const define = defineTypedRule<Options>()

const rule = define({
  meta: {
    schema: [
      {
        type: 'object',
        properties: { suggestRemoval: { type: 'boolean' } },
        additionalProperties: false,
      },
    ],
    defaultOptions: [{ suggestRemoval: true }],
    hasSuggestions: true,
    messages: {
      unexpected: 'Unexpected {{ statement }} statement.',
      replace: 'Replace the statement with an empty statement.',
    },
  },
  create({ options, report }) {
    const [{ suggestRemoval }] = options
    return {
      DebuggerStatement(node) {
        report({
          node,
          messageId: 'unexpected',
          data: { statement: 'debugger' },
          suggest: suggestRemoval
            ? [
                {
                  messageId: 'replace',
                  fix: fixer => fixer.replaceText(node, ';'),
                },
              ]
            : [],
        })
      },
    }
  },
})

const messageId = 'unexpected' satisfies RuleMessageIdOf<typeof rule>

run({
  name: 'no-debugger-statement',
  rule,
  valid: ['if (debug) ;', "log('debugger')"],
  invalid: [
    {
      code: 'if (debug) debugger;',
      errors: [
        {
          messageId,
          data: { statement: 'debugger' },
          suggestions: [{ messageId: 'replace', output: 'if (debug) ;' }],
        },
      ],
      output: null,
    },
    {
      code: 'debugger;',
      options: [{ suggestRemoval: false }],
      errors: [{ messageId, suggestions: [] }],
    },
  ],
})
```

The tester checks the rendered diagnostic when `data` accompanies `messageId`. The outer `output: null` checks that no automatic fix ran. Each suggestion has its own complete expected output. For inline text, use `message` on an error or `desc` on a suggestion and omit `messageId` and `data`.

Keep file-specific state inside `create`. If the host reuses a visitor through [createOnce](./create-once.md), read options for each file in a hook or visitor.

## Share a typed diagnostic between visitors

Use `RuleContext` for the part of the rule that consumes the host context and `RuleDiagnostic` for a report built separately. `OxlintRuleOptions` preserves the host's option list when no custom tuple is needed. Use `satisfies TypedRule` to check the exported rule without widening its inferred type.

Here `NodeType` checks the visitor key, `NodeOfType` selects all literal nodes, and `LiteralOf<string>` limits the reporter to string literals. The policy flags a placeholder string in any literal position.

```ts
import { defineTypedRule } from 'oxlint-plugin-kit'
import type {
  LiteralOf,
  NodeOfType,
  NodeType,
  OxlintRuleOptions,
  RuleContext,
  RuleDiagnostic,
  TypedRule,
} from 'oxlint-plugin-kit'
import { run } from 'oxlint-plugin-kit/node-tester'

const kind = 'Literal' satisfies NodeType
type Message = 'placeholder'

function check(
  context: RuleContext<OxlintRuleOptions, Message>,
  node: LiteralOf<string>,
) {
  if (node.value !== 'REPLACE_ME') return
  const diagnostic: RuleDiagnostic<Message> = { node, messageId: 'placeholder' }
  context.report(diagnostic)
}

const rule = defineTypedRule({
  meta: { messages: { placeholder: 'Replace this placeholder.' } },
  create(context) {
    return {
      [kind](node: NodeOfType<typeof kind>) {
        if (typeof node.value === 'string') check(context, node)
      },
    }
  },
}) satisfies TypedRule<undefined, Message>

run({
  name: 'no-placeholder',
  rule,
  valid: ['use(42)', 'use(/REPLACE_ME/)', 'use("ready")'],
  invalid: [
    {
      code: 'use("REPLACE_ME")',
      errors: [{ messageId: 'placeholder', line: 1, column: 4 }],
    },
  ],
})
```
