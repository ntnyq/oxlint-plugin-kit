# Oxlint rules and tests

Start with the direct factory for a rule without options. See [rule definitions](./rules.md) for typed messages and suggestions, [options](./options.md) for schema defaults, and [createOnce](./create-once.md) for reusable visitors.

## Match a nested import path

This rule reports `node:fs` calls through `promises.readFile`, including destructuring. The exact path check permits the top-level `readFile` export and local methods.

```ts
import { defineTypedRule, getImportedCalleePath } from 'oxlint-plugin-kit'
import type { ImportedCalleePath } from 'oxlint-plugin-kit'
import { run } from 'oxlint-plugin-kit/node-tester'

const rule = defineTypedRule({
  meta: {
    messages: { forbidden: 'Avoid fs.promises.readFile().' },
  },
  create(context) {
    return {
      CallExpression(node) {
        const target: ImportedCalleePath | undefined = getImportedCalleePath(
          context.sourceCode,
          node,
        )
        if (target?.source !== 'node:fs') return
        const { path } = target
        if (
          path.length === 2
          && path[0] === 'promises'
          && path[1] === 'readFile'
        ) {
          context.report({ node: node.callee, messageId: 'forbidden' })
        }
      },
    }
  },
})

run({
  name: 'no-fs-promises-read-file',
  rule,
  valid: [
    "import { readFile } from 'node:fs'; readFile()",
    "import { promises as io } from 'node:fs'; function f(io) { io.readFile() }",
    "import * as fs from 'node:fs'; fs.promises[key]()",
  ],
  invalid: [
    {
      code: "import * as fs from 'node:fs'; const { readFile: read } = fs.promises; read()",
      errors: [{ messageId: 'forbidden' }],
    },
  ],
})
```

Save the example as a TypeScript test in an ESM project with Oxlint installed. Run it with `node --test` on a Node version supporting type stripping. See [test runners](./testers.md) for the other entry points and the positional `runClassic` API.
