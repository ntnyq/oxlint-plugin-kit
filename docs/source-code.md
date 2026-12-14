# Source code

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
