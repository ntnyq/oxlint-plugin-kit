# Declaration JSDoc

## Require documentation on exported functions

Use the export as the starting point so the rule only visits direct exports. Check the declaration's associated JSDoc and report the function head when documentation is absent. Re-exports and exports of existing bindings have no function declaration at this site.

```ts
import {
  defineTypedRule,
  getDeclarationJsdoc,
  getFunctionHeadLocation,
} from 'oxlint-plugin-kit'
import { run } from 'oxlint-plugin-kit/node-tester'

const rule = defineTypedRule({
  meta: { messages: { docs: 'Document this exported function.' } },
  create({ sourceCode, report }) {
    return {
      ExportNamedDeclaration(node) {
        const fn = node.declaration
        if (fn?.type !== 'FunctionDeclaration') return
        if (getDeclarationJsdoc(sourceCode, node)) return
        report({
          loc: getFunctionHeadLocation(fn, sourceCode),
          messageId: 'docs',
        })
      },
    }
  },
})

run({
  name: 'document-named-functions',
  rule,
  valid: [
    '/** Parse a record. */\n// Implementation note\nexport function parse() {}',
    'function local() {}',
    "export { parse } from './parser'",
    'function parse() {}\nexport { parse }',
  ],
  invalid: [
    {
      code: '/** @file Parser utilities. */\nexport function parse() {}',
      errors: [{ messageId: 'docs', line: 2, column: 7, endColumn: 21 }],
    },
    {
      filename: 'api.ts',
      code: '/* Ordinary block */\nexport function identity<T>(x: T) { return x }',
      errors: [{ messageId: 'docs', line: 2, column: 7 }],
    },
    {
      code: 'start() /** A trailing note. */\nexport function stop() {}',
      errors: [{ messageId: 'docs', line: 2 }],
    },
  ],
})
```

## Adapt the declaration policy

`getDeclarationJsdoc(sourceCode, node)` returns the associated comment or `undefined`. It accounts for export wrappers, decorators, and intervening ordinary comments. Inspect `comment.value` for content checks. A presence check alone accepts a block with no useful description.

For default exports, add an `ExportDefaultDeclaration` visitor and narrow its declaration before reporting. For exported arrow functions, look up documentation on the declaration and pass the arrow itself to `getFunctionHeadLocation` to highlight `=>`. Visiting both an export and its inner function can produce duplicate diagnostics.
