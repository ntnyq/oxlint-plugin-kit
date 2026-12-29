# AST traversal and write targets

## Detect writes to a property inside a loop

Suppose a rule flags writes to any property named `status` in a `for...of` statement. A read such as `row.status` is allowed. So is a write inside a nested callback, which has its own execution context.

Start at `MemberExpression` to cover assignments, updates, deletions, and destructuring targets in one visitor. Check the write position before resolving a computed key. Compare execution owners because walking ancestors alone also reaches loops outside the current function.

```ts
import {
  defineTypedRule,
  findAncestor,
  getExecutionOwner,
  getStaticPropertyName,
  isWriteTarget,
} from 'oxlint-plugin-kit'
import { run } from 'oxlint-plugin-kit/node-tester'

const rule = defineTypedRule({
  meta: { messages: { write: 'Avoid writing status during iteration.' } },
  create({ sourceCode, report }) {
    return {
      MemberExpression(node) {
        if (!isWriteTarget(node)) return
        const loop = findAncestor(node, 'ForOfStatement')
        if (!loop || getExecutionOwner(node) !== getExecutionOwner(loop)) return
        if (getStaticPropertyName(node, sourceCode) === 'status') {
          report({ node: node.property, messageId: 'write' })
        }
      },
    }
  },
})

run({
  name: 'no-loop-status-write',
  rule,
  valid: [
    'row.status = 1',
    'for (const row of rows) log(row.status)',
    'for (const row of rows) row.status.code = 1',
    'for (const row of rows) later(() => { row.status = 1 })',
    'for (const row of rows) row[key]++',
  ],
  invalid: [
    {
      code: 'for (const row of rows) row.status++',
      errors: [{ messageId: 'write', line: 1, column: 28 }],
    },
    {
      filename: 'rows.ts',
      code: "const key = 'status' as const; for (const row of rows) delete row[key]",
      errors: [{ messageId: 'write' }],
    },
    {
      code: 'for (const row of rows) ({ value: row.status } = input)',
      errors: [{ messageId: 'write' }],
    },
  ],
})
```

In `row.status.code = 1`, the write target is `row.status.code`. The inner member only supplies its receiver. For a computed key, reporting `node.property` highlights the expression at the write site, even when a constant declared elsewhere supplied the name.

## Adapt the visitor

- For identifier writes such as `status++`, inspect `findReference(sourceCode, node)?.isWrite()` in an identifier visitor. See [binding identity](./scope.md).
- For method calls, use `getMemberCall(node, sourceCode)` in a call visitor. Check `call.callee.optional` for `obj?.run()` and `node.optional` for `obj.run?.()`.
- Use `unwrapExpression` to inspect a receiver wrapped in `as` or `satisfies`. It preserves optional chains by default. Retain the original node for locations and fixes.
