# Comments and lint directives

## Require an issue number on TODO comments

Scan the combined token stream once in `Program`. Narrow each entry with `isComment` before inspecting its value. This keeps TODO text inside strings and regular expressions out of the rule. The policy checks the first marker in a line or block comment and allows `TODO(#123)`.

```ts
import { defineTypedRule, isComment } from 'oxlint-plugin-kit'
import { run } from 'oxlint-plugin-kit/node-tester'

const rule = defineTypedRule({
  meta: { messages: { issue: 'Link this TODO to an issue.' } },
  create({ sourceCode, report }) {
    return {
      Program() {
        for (const token of sourceCode.tokensAndComments) {
          if (!isComment(token) || token.type === 'Shebang') continue
          const text = token.value.trimStart()
          if (!/^TODO\b/u.test(text) || /^TODO\(#[1-9]\d*\)/u.test(text))
            continue
          report({ loc: token.loc, messageId: 'issue' })
        }
      },
    }
  },
})

run({
  name: 'todo-issue',
  rule,
  valid: [
    "const label = '// TODO later'",
    'const marker = /TODO/',
    '// TODO(#42) replace the stub',
    '/* TODO(#7) migrate */',
  ],
  invalid: [
    {
      code: 'start() // TODO retry',
      errors: [{ messageId: 'issue', line: 1, column: 8 }],
    },
    {
      code: '/* TODO migrate */\n// TODO(#0) retry',
      errors: [{ messageId: 'issue' }, { messageId: 'issue' }],
    },
  ],
})
```

Comment values exclude the delimiters. The reported location includes them. Use [declaration JSDoc lookup](./jsdoc.md) when the rule depends on which declaration a comment documents.

## Require a reason for a targeted suppression

Use Oxlint's parsed directives to distinguish a rule ID from its justification. This policy only checks next-line suppressions that explicitly name `no-console`. An empty `ruleIds` array means the directive applies to every rule. Handle that case separately if the project also restricts blanket suppressions.

```ts
import { defineTypedRule, getLintDirectives } from 'oxlint-plugin-kit'
import type { LintDirective } from 'oxlint-plugin-kit'
import { run } from 'oxlint-plugin-kit/node-tester'

function needsReason(directive: LintDirective) {
  return (
    directive.type === 'disable-next-line'
    && directive.ruleIds.includes('no-console')
    && !directive.justification.trim()
  )
}

const rule = defineTypedRule({
  meta: { messages: { reason: 'Explain this no-console suppression.' } },
  create({ sourceCode, report }) {
    return {
      Program() {
        const { directives } = getLintDirectives(sourceCode)
        for (const directive of directives) {
          if (!needsReason(directive)) continue
          report({ loc: directive.node.loc, messageId: 'reason' })
        }
      },
    }
  },
})

run({
  name: 'console-suppression-reason',
  rule,
  valid: [
    '// oxlint-disable-next-line no-console -- CLI output\nconsole.log(result)',
    '// oxlint-disable-next-line no-alert\nalert(message)',
    '/* eslint-enable no-console */',
  ],
  invalid: [
    {
      code: '// oxlint-disable-next-line no-alert, no-console\nconsole.log(result)',
      errors: [{ messageId: 'reason', line: 1, column: 0 }],
    },
  ],
})
```

The returned `problems` array contains native directive parsing problems. Keep those separate from policy violations on successfully parsed directives.

## Check each item before moving it

A report on a container can affect disabled children. Call `isRuleDisabledAt` for each child using the configured rule ID and keep section markers outside the selected range. For inline block comments, `disable-line` protects preceding code and `disable-next-line` protects following code on the same line and the next line. When restoring grouping parentheses, the range stops before a pair containing a boundary comment. Each range query checks a custom boundary at most once per comment. Use a stateless predicate across comments. Triple-slash references, rule configuration blocks and `/* exported name */` stay in place. Ordinary notes starting with `global`, `eslint` or `oxlint` can move with the node. This example reports an array if an enabled item has a leading review note.

```ts
import {
  defineTypedRule,
  getNodeRangeWithComments,
  isRuleDisabledAt,
} from 'oxlint-plugin-kit'
import type { NodeRangeWithCommentsOptions } from 'oxlint-plugin-kit'
import { run } from 'oxlint-plugin-kit/node-tester'

const options: NodeRangeWithCommentsOptions = {
  includeParentheses: true,
  isBoundary: comment => comment.value.trimStart().startsWith('#region'),
}
const rule = defineTypedRule({
  meta: { messages: { review: 'Review the annotated item.' } },
  create({ sourceCode, report }) {
    return {
      ArrayExpression(node) {
        for (const item of node.elements) {
          if (!item || isRuleDisabledAt(sourceCode, item, 'demo/review'))
            continue
          const [start] = getNodeRangeWithComments(sourceCode, item, options)
          if (sourceCode.text.slice(start, item.range[0]).includes('REVIEW')) {
            report({ node, messageId: 'review' })
            break
          }
        }
      },
    }
  },
})

run({
  name: 'review',
  rule,
  valid: [
    '[\n// oxlint-disable-next-line demo/review\n/* REVIEW */ value]',
    '[\n// REVIEW\n// #region\nvalue]',
    '[/* oxlint-disable-next-line demo/review */ /* REVIEW */ value]',
    '[(/* #region REVIEW */ (value))]',
    '[/* exported REVIEW */ value]',
    '[/* REVIEW */ value // oxlint-disable-line demo/review\n]',
    '[(/* eslint no-alert: "off" -- REVIEW */ value)]',
  ],
  invalid: [
    {
      code: '[/* eslint migration REVIEW */ value]',
      errors: [{ messageId: 'review' }],
    },
    {
      code: '[/* oxlint-disable-line demo/review */ /* REVIEW */ value]',
      errors: [{ messageId: 'review' }],
    },
    {
      code: '[\n// REVIEW\nvalue]',
      errors: [{ messageId: 'review' }],
    },
  ],
})
```
