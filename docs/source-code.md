# Source code

## `getLinesBetween(left, right, sourceCode?)`

Counts complete lines after the end of `left` and before the start of `right`. Same-line, adjacent, overlapping, and reversed inputs give zero. Supply `context.sourceCode` to count only empty or whitespace-only lines. Both inputs can be nodes, tokens, or comments with a `loc`.

```ts
import { getLinesBetween } from 'oxlint-plugin-kit'

// For the two statements in "start();\n// note\n\nfinish()".
getLinesBetween(left, right) // 2
getLinesBetween(left, right, context.sourceCode) // 1
```

## `isNodeOnSingleLine(node)`

Returns `true` when the start and end of a node, token, or comment have the same line number. A multiline call such as `send(\n  value\n)` returns `false` even if every argument fits on one line.

## `isPunctuator(token, value?)`

Checks an Oxlint `Token | Comment | null | undefined`. Omit the value to narrow to `PunctuatorToken`, or pass a single string literal to narrow both the token kind and its `value`. A dynamically selected string checks for an exact match and returns a boolean without narrowing.

```ts
import { isPunctuator } from 'oxlint-plugin-kit'

// Inside an ArrowFunctionExpression visitor.
const arrow = context.sourceCode.getTokenBefore(node.body, token =>
  isPunctuator(token, '=>'),
)
```

## `isComment(token)`

Narrows a `Token | Comment | null | undefined` to Oxlint's `Comment` when it is a line, block, or shebang comment. Use it with `sourceCode.tokensAndComments.filter(isComment)` to collect comments.

## `getFunctionHeadLocation(node, sourceCode)`

Accepts an `ESTree.Function | ESTree.ArrowFunctionExpression` and returns an Oxlint `Location` for a diagnostic. For an arrow function it locates the `=>` token and falls back to the node's location. For a function or method it spans from the header start to the opening parenthesis of the parameter list, or to the end of the function node when that token is unavailable.

```ts
import { getFunctionHeadLocation } from 'oxlint-plugin-kit'

// Inside a FunctionDeclaration visitor.
context.report({
  loc: getFunctionHeadLocation(node, context.sourceCode),
  message: 'Review this function.',
})
```

## `getParenthesizedRange(sourceCode, node)`

Returns the node's `[start, end]` range extended to include surrounding grouping parentheses. For the argument in `fn(((value)))`, the range covers `((value))`. Required delimiters such as call, parameter list, and control statement parentheses are excluded. In TypeScript's `import pkg = require('pkg')`, the module literal's range covers only `'pkg'`. Comments inside the range are included.

## `getLintDirectives(sourceCode)`

Reads Oxlint's parsed enable and disable directives via `sourceCode.getDisableDirectives()`. Returns an object containing `directives: LintDirective[]` and Oxlint's original `problems` array.

A `LintDirective` carries the native `type`, `node`, `value`, and `justification` fields and adds `ruleIds: string[]` with trimmed IDs. An empty list applies to all rules.

## `getDeclarationJsdoc(sourceCode, node)`

Accepts a declaration or an export containing a declaration as an `ESTree.Node`. Returns the nearest associated JSDoc block as an Oxlint `Comment`, or `undefined` when absent. It checks leading comments on export and expression wrappers and decorators, skipping file headers and trailing comments on the preceding statement.

## `isRuleDisabledAt(sourceCode, node, ruleId)`

Checks the start of a node or token against Oxlint's parsed ESLint and Oxlint directives. Pass the exact configured rule ID, including the plugin alias. Oxlint compares the diagnostic start with the comment position. A `disable-line` comment covers the part of its starting line before the comment. A `disable-next-line` comment covers the rest of its ending line and the entire following line.

```js
first() // oxlint-disable-line demo/check
second()
third()
/* oxlint-disable-next-line demo/check */ fourth()
fifth()
```

For `demo/check`, the disabled calls are `first`, `fourth` and `fifth`.

Blanket and named regions are independent. A named `enable` closes the matching named region and a bare `enable` closes a blanket region.

The first query indexes directives for the file. Later queries can visit nodes in any order. Before moving several items in one fix, check each item. Oxlint can suppress a report on one item while a report on its neighbor still edits both.

```ts
import { isRuleDisabledAt } from 'oxlint-plugin-kit'

const protectedItem = isRuleDisabledAt(
  context.sourceCode,
  node,
  'custom/sort-keys',
)
```

## `getNodeRangeWithComments(sourceCode, node, options?)`

Returns a half-open range for slicing or replacing the node and adjacent comments. The range excludes outer whitespace and separators. Blank lines, shebangs, tagged file notices, lint directives and TypeScript suppression comments stop expansion. File-level boundaries include TypeScript triple-slash references, `@ts-check`, `@ts-nocheck`, block directives such as `/* eslint no-alert: "off" */`, `/* oxlint no-alert: "off" */`, `eslint-env`, `global`, `globals` and `exported`. Ordinary notes such as `// global settings` and `/* eslint migration notes */` stay with the node. A comment after code on the previous line stays with that code.

`NodeRangeWithCommentsOptions` accepts the following fields.

- `includeLeadingComments` defaults to `true`.
- `includeTrailingComments` defaults to `false`. Enable it for comments starting on the same line as the node's end.
- `includeParentheses` defaults to `false`. Enable it to add grouping parentheses one pair at a time. A protected comment or custom boundary on either side stops that pair from being added. For `(/* #region */ (value))` with the boundary below, the range for `value` includes only `(value)`.
- `isBoundary(comment)` stops expansion before a matching comment in either direction. Each query calls the predicate at most once per comment, even when a rejected pair of parentheses exposes the same comment again.

```ts
import { getNodeRangeWithComments } from 'oxlint-plugin-kit'

const range = getNodeRangeWithComments(context.sourceCode, node, {
  includeParentheses: true,
  isBoundary: comment => comment.value.trimStart().startsWith('#region'),
})
const text = context.sourceCode.text.slice(...range)
```
