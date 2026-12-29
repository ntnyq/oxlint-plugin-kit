# Reusing visitors with createOnce

Use `create` when each file should receive a fresh closure. With `createOnce`, Oxlint can reuse the returned visitors across files. When a rule provides both entry points, Oxlint selects `createOnce`.

## Report repeated registrations within one file

The example checks literal names passed to direct calls spelled `register`. A name used once in each of two files is valid. Returning `false` from `before` skips files where the rule is disabled or the filename ends in `.generated.ts`.

```ts
import { defineTypedRuleFromSchema, getStaticString } from 'oxlint-plugin-kit'
import { run } from 'oxlint-plugin-kit/node-tester'

const rule = defineTypedRuleFromSchema({
  meta: {
    schema: [{ type: 'boolean' }],
    defaultOptions: [true],
    messages: { repeated: 'Already registered {{ name }} in this file.' },
  },
  createOnce(context) {
    const names = new Set<string>()
    return {
      before() {
        names.clear()
        return context.options[0] && !context.filename.endsWith('.generated.ts')
      },
      CallExpression(node) {
        if (
          node.callee.type !== 'Identifier'
          || node.callee.name !== 'register'
        )
          return
        const first = node.arguments[0]
        if (!first || first.type === 'SpreadElement') return
        const name = getStaticString(first, context.sourceCode)
        if (name === undefined) return
        if (names.has(name)) {
          context.report({ node: first, messageId: 'repeated', data: { name } })
        }
        names.add(name)
      },
      after() {
        names.clear()
      },
    }
  },
})

run({
  name: 'unique-registrations',
  rule,
  valid: [
    { filename: 'first.ts', code: "register('open')" },
    { filename: 'second.ts', code: "const key = 'open'; register(key)" },
    { filename: 'ui.generated.ts', code: "register('a'); register('a')" },
    {
      filename: 'disabled.ts',
      code: "register('x'); register('x')",
      options: [false],
    },
    'register(dynamic); register(dynamic)',
  ],
  invalid: [
    {
      filename: 'enabled.ts',
      code: "const key = 'open' as const\nregister(key)\nregister('open')",
      errors: [
        { messageId: 'repeated', data: { name: 'open' }, line: 3, column: 9 },
      ],
    },
    {
      filename: 'next.js',
      code: "register('open'); register('open')",
      errors: [{ messageId: 'repeated', data: { name: 'open' } }],
    },
  ],
})
```

## Place state in the right hook

| Phase                 | Work                                                                                                          |
| --------------------- | ------------------------------------------------------------------------------------------------------------- |
| `createOnce(context)` | Allocate reusable containers and immutable lookup tables. Keep the context object available to the hooks.     |
| `before()`            | Reset per-file state, read current options and filename, and decide whether to visit the file.                |
| Visitors              | Read the current `context.sourceCode` and report nodes from this traversal.                                   |
| `Program:exit`        | Perform checks that need the complete program and its root node.                                              |
| `after()`             | Release retained values after processing. Clearing the set here releases strings before another file arrives. |

Do not capture `context.sourceCode`, `context.filename`, or `context.options` in the outer factory. The reset in `before` makes each traversal independent of previous cleanup. For a regression involving visitor reuse, also lint multiple files in a single Oxlint invocation with `--threads=1`. Test runners may isolate individual cases.
