# Tokens and punctuation

## Remove a redundant union member

In TypeScript, `T | never` simplifies to `T`. This rule handles a trailing bare `never` when at least one other member remains. The AST identifies the type. Token lookup identifies the adjacent pipe without matching a pipe inside a string literal or comment.

```ts
import {
  defineTypedRule,
  isPunctuator,
  removeSeparatedItem,
} from 'oxlint-plugin-kit'
import { run } from 'oxlint-plugin-kit/node-tester'

const rule = defineTypedRule({
  meta: {
    fixable: 'code',
    messages: {
      redundant: 'Remove the trailing never member.',
    },
  },
  create({ sourceCode, report }) {
    return {
      TSUnionType(node) {
        const last = node.types.at(-1)
        if (node.types.length < 2 || last?.type !== 'TSNeverKeyword') return
        const pipe = sourceCode.getTokenBefore(last)
        report({
          node: last,
          messageId: 'redundant',
          fix(fixer) {
            if (!isPunctuator(pipe, '|')) return
            return removeSeparatedItem(fixer, sourceCode, last, pipe)
          },
        })
      },
    }
  },
})

run({
  name: 'no-trailing-never',
  rule,
  valid: [
    { filename: 'a.ts', code: 'type T = never' },
    { filename: 'a.ts', code: "type T = '|' | 'never'" },
    { filename: 'a.ts', code: 'type T = never | string' },
    { filename: 'a.ts', code: 'type T = string' },
  ],
  invalid: [
    {
      filename: 'a.ts',
      code: 'type T = string|never',
      errors: [
        {
          messageId: 'redundant',
          column: 16,
        },
      ],
      output: 'type T = string',
    },
    {
      filename: 'a.ts',
      code: 'type T = string|/* keep | */never',
      errors: [
        {
          messageId: 'redundant',
        },
      ],
      output: 'type T = string/* keep | */',
    },
  ],
})
```

## Check adjacency before editing

- `getTokenBefore(last)` skips comments by default. The separator helper preserves comments between the pipe and the member. A filtered search for any earlier pipe could skip intervening syntax.
- `isPunctuator(token, '|')` accepts a missing token and narrows a match to a punctuation token with that exact value. If the check fails, keep the diagnostic and decline the fix.
- For a comma list, use [removeCommaSeparatedItem](./fixes.md) with the original list. For comment-aware traversal, use [tokensAndComments](./comments.md).
