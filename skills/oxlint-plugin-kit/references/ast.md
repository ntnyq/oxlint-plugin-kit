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

## Distinguish a direct invocation from a stored function

Use `isImmediatelyInvoked(node)` on the function itself. Use `isInsideDeferredFunction(node, boundary)` on a read or write inside it. The search excludes the boundary and continues past direct calls, constructor invocations, and callbacks passed to calls. The deferred check follows the last expression in a sequence and treats an inline template tag as invoked. It skips the method enclosing a parameter decorator and treats generator bodies as deferred.

Use `isInsideDeferredFunction` for reads inside arrows invoked through `call` or `apply`, including template tags. Optional chains and TypeScript assertions can wrap the member together. In `(0, () => read()).call(null)` the arrow remains the receiver. In `(0, (() => read()).call)(null)` the method loses its receiver. Keep the direct-callee check when a rule should skip tags and member calls. Match the binding separately for API-specific behavior such as timers and native Promise executors.

This rule flags an immediately invoked arrow in a variable initializer, including one wrapped in a TypeScript assertion. Check the bounds of `declaration.init` to skip calls in a destructuring pattern. Skip the same invocation inside a stored function.

```ts
import {
  defineTypedRule,
  findAncestor,
  isImmediatelyInvoked,
  isInsideDeferredFunction,
} from 'oxlint-plugin-kit'
import { run } from 'oxlint-plugin-kit/node-tester'

const rule = defineTypedRule({
  meta: {
    messages: { eager: 'Avoid calling an inline arrow during initialization.' },
  },
  create({ report }) {
    return {
      ArrowFunctionExpression(node) {
        if (!isImmediatelyInvoked(node)) return
        const declaration = findAncestor(node, 'VariableDeclarator')
        const init = declaration?.init
        if (
          !init
          || node.range[0] < init.range[0]
          || node.range[1] > init.range[1]
        )
          return
        if (!isInsideDeferredFunction(node, declaration)) {
          report({ node, messageId: 'eager' })
        }
      },
    }
  },
})

run({
  name: 'no-eager-arrow',
  rule,
  valid: [
    'const x = run(() => read())',
    'const x = () => (() => read())()',
    'const { value = (() => read())() } = input',
    'const { [(() => key)()]: value } = input',
    'const x = (() => read()).call(null)',
    'const x = ((() => read())?.apply)(null, [])',
    'const x = (() => read())`tag`',
    'const x = (() => read()).apply`tag`',
    { filename: 'wrapped.ts', code: 'const x = ((() => read())?.call!)(null)' },
  ],
  invalid: [
    {
      code: 'const { value } = (() => read())()',
      errors: [{ messageId: 'eager' }],
    },
    { code: 'const x = (() => read())()', errors: [{ messageId: 'eager' }] },
    {
      filename: 'value.ts',
      code: 'const x = ((() => read()) as Reader)()',
      errors: [{ messageId: 'eager' }],
    },
  ],
})
```

## Match a qualified method decorator

Start at the declaration that the rule governs. A method visitor skips decorators on the class and its parameters. Read the original decorators from the read-only array in source order and report on the matching decorator so the diagnostic covers its arguments too.

Compare the full local path to distinguish `@api.get` from `@cache.get`. Pass `sourceCode` for constant keys. Skip `undefined` results such as unknown computed keys. If the rule depends on the package that supplied a decorator, also verify the import binding using [import tracking](./imports.md).

```ts
import {
  defineTypedRule,
  getDecoratorName,
  getNodeDecorators,
} from 'oxlint-plugin-kit'
import { run } from 'oxlint-plugin-kit/node-tester'

const rule = defineTypedRule({
  meta: { messages: { legacy: 'Replace the legacy route decorator.' } },
  create({ report, sourceCode }) {
    return {
      MethodDefinition(node) {
        for (const decorator of getNodeDecorators(node)) {
          if (getDecoratorName(decorator, sourceCode) === 'api.get') {
            report({ node: decorator, messageId: 'legacy' })
          }
        }
      },
    }
  },
})

run({
  name: 'no-legacy-route',
  rule,
  valid: [
    '@api.get class Users { list() {} }',
    'class Users { @cache.get() list() {} }',
    'class Users { @(api[key]) list() {} }',
  ],
  invalid: [
    {
      code: "class Users {\n  @logged\n  @api.get('/users') list() {}\n}",
      errors: [{ messageId: 'legacy', line: 3, column: 2 }],
    },
    {
      filename: 'routes.ts',
      code: "const key = 'get' as const; class Users { @(api[key]) list() {} }",
      errors: [{ messageId: 'legacy' }],
    },
  ],
})
```

## Check each group of adjacent statements

Use `partitionNodes` before checking a group. This rule allows at most two statements per block of top-level statements separated by blank lines. Keep the complete statement list so filtering cannot make distant nodes adjacent.

```ts
import {
  defineTypedRule,
  getLinesBetween,
  partitionNodes,
} from 'oxlint-plugin-kit'
import { run } from 'oxlint-plugin-kit/node-tester'

const rule = defineTypedRule({
  meta: { messages: { split: 'Start a new group with a blank line.' } },
  create({ report, sourceCode }) {
    return {
      Program(node) {
        const groups = partitionNodes(
          node.body,
          (left, right) => getLinesBetween(left, right, sourceCode) > 0,
        )
        for (const group of groups) {
          const third = group[2]
          if (third) report({ node: third, messageId: 'split' })
        }
      },
    }
  },
})

run({
  name: 'short-statement-groups',
  rule,
  valid: ['a(); b();\n\nc()', 'a();\n\nb(); c()'],
  invalid: [
    {
      code: 'a(); b();\n// note\nc()',
      errors: [{ messageId: 'split', line: 3, column: 0 }],
    },
  ],
})
```
