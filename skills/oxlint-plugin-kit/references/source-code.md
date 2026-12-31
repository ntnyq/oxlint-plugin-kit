# SourceCode and diagnostic ranges

## Require grouping around conditional arguments

A call such as `send(ok ? a : b)` has mandatory call parentheses. This rule asks for a separate pair around a conditional argument, as in `send((ok ? a : b))`. Compare source ranges to distinguish those two forms. Searching for the nearest opening parenthesis would accept both.

```ts
import { defineTypedRule, getParenthesizedRange } from 'oxlint-plugin-kit'
import { run } from 'oxlint-plugin-kit/node-tester'

const rule = defineTypedRule({
  meta: { messages: { group: 'Group this conditional argument.' } },
  create({ sourceCode, report }) {
    return {
      CallExpression(node) {
        for (const arg of node.arguments) {
          if (arg.type !== 'ConditionalExpression') continue
          const [start, end] = getParenthesizedRange(sourceCode, arg)
          if (start < arg.range[0] && end > arg.range[1]) continue
          report({
            loc: {
              start: sourceCode.getLocFromIndex(start),
              end: sourceCode.getLocFromIndex(end),
            },
            messageId: 'group',
          })
        }
      },
    }
  },
})

run({
  name: 'group-conditional-arguments',
  rule,
  valid: [
    'send((ok ? a : b))',
    'send(first, (/* choose */ ok ? a : b))',
    'send(ok && value)',
    'const value = ok ? a : b',
  ],
  invalid: [
    {
      code: 'send(ok ? a : b)',
      errors: [{ messageId: 'group', line: 1, column: 5, endColumn: 15 }],
    },
    {
      filename: 'send.ts',
      code: 'send<string>(first,\n  ok ? a : b)',
      errors: [{ messageId: 'group', line: 2, column: 2 }],
    },
  ],
})
```

## Choose the representation

| Task                                                        | SourceCode operation                                                |
| ----------------------------------------------------------- | ------------------------------------------------------------------- |
| Read the exact spelling of a node                           | `sourceCode.getText(node)`                                          |
| Include outer grouping and comments between the parentheses | `sourceCode.text.slice(...getParenthesizedRange(sourceCode, node))` |
| Convert an offset to a location                             | `sourceCode.getLocFromIndex(offset)`                                |
| Convert a location back to an offset                        | `sourceCode.getIndexFromLoc(loc.start)`                             |
| Highlight a function header or arrow                        | [Use getFunctionHeadLocation](./jsdoc.md)                           |

Ranges use an exclusive end. In the first invalid case the closing call parenthesis starts at column 15 and sits outside the reported range. A report covering the original argument can also use `node: arg`. Use `loc` for a span that has no single corresponding AST node.

The example only inspects direct conditional arguments. Decide whether TypeScript assertions around the whole expression also count before using `unwrapExpression`. Keep the original argument when measuring the outer grouping.

## Require a blank line after a multiline import

Check the entire import with `isNodeOnSingleLine`. Pass `sourceCode` to `getLinesBetween` so that a comment alone cannot satisfy the spacing rule. Omit it when all intervening lines count.

```ts
import {
  defineTypedRule,
  getLinesBetween,
  isNodeOnSingleLine,
} from 'oxlint-plugin-kit'
import { run } from 'oxlint-plugin-kit/node-tester'

const rule = defineTypedRule({
  meta: { messages: { gap: 'Leave a blank line after a multiline import.' } },
  create({ sourceCode, report }) {
    return {
      Program({ body }) {
        for (const [index, node] of body.entries()) {
          if (node.type !== 'ImportDeclaration' || isNodeOnSingleLine(node))
            continue
          const next = body[index + 1]
          if (next && getLinesBetween(node, next, sourceCode) === 0) {
            report({ node: next, messageId: 'gap' })
          }
        }
      },
    }
  },
})

const multiline = "import {\n  read,\n} from 'io'"

run({
  name: 'space-after-multiline-import',
  rule,
  valid: [
    "import { read } from 'io'\nread()",
    multiline,
    multiline + '\n  \nread()',
  ],
  invalid: [
    {
      code: multiline + '\n// open file\nread()',
      errors: [{ messageId: 'gap', line: 5, column: 0 }],
    },
  ],
})
```
