# Import tracking

## Distinguish invoking a function from passing it as a value

A rule flags calls to `readFileSync` from `node:fs` and gives a separate diagnostic when the function is the first argument of a call spelled `register(...)`. In `register(read())`, report only the inner call. In `register(read)`, report the callback identifier.

```ts
import {
  defineTypedRule,
  getImportedCalleePath,
  getImportedExpressionPath,
} from 'oxlint-plugin-kit'
import type { ImportedExpressionPath } from 'oxlint-plugin-kit'
import { run } from 'oxlint-plugin-kit/node-tester'

function isSyncReader(target: ImportedExpressionPath | undefined) {
  return (
    target?.source === 'node:fs'
    && target.path.length === 1
    && target.path[0] === 'readFileSync'
  )
}

const rule = defineTypedRule({
  meta: {
    messages: {
      call: 'Use an asynchronous file reader.',
      callback: 'Register an asynchronous callback.',
    },
  },
  create({ sourceCode, report }) {
    return {
      CallExpression(node) {
        if (isSyncReader(getImportedCalleePath(sourceCode, node))) {
          report({ node: node.callee, messageId: 'call' })
        }
        if (
          node.callee.type !== 'Identifier'
          || node.callee.name !== 'register'
        )
          return
        const first = node.arguments[0]
        if (!first || first.type === 'SpreadElement') return
        if (isSyncReader(getImportedExpressionPath(sourceCode, first))) {
          report({ node: first, messageId: 'callback' })
        }
      },
    }
  },
})

run({
  name: 'no-sync-reader',
  rule,
  valid: [
    "import { readFileSync } from 'other'; readFileSync()",
    "import * as fs from 'node:fs'; register(fs); fs[key]()",
    "import * as fs from 'node:fs'; fs.extra.readFileSync()",
    "import fs from 'node:fs'; fs.readFileSync()",
    "import { readFileSync } from 'node:fs'; register('file', readFileSync)",
    "import { readFileSync as read } from 'node:fs'; function f(read) { read() }",
    "import { readFileSync } from 'node:fs'; let read = readFileSync; read()",
    {
      filename: 'types.ts',
      code: "import type { readFileSync } from 'node:fs'; type Read = typeof readFileSync",
    },
  ],
  invalid: [
    {
      code: "import { readFileSync as read } from 'node:fs'\nregister(read())",
      errors: [{ messageId: 'call', line: 2, column: 9 }],
    },
    {
      code: "import * as fs from 'node:fs'; const { readFileSync: read } = fs; register(read)",
      errors: [{ messageId: 'callback' }],
    },
    {
      filename: 'reader.ts',
      code: "import * as fs from 'node:fs'; const key = 'readFileSync' as const; fs[key]()",
      errors: [{ messageId: 'call' }],
    },
  ],
})
```

The source comparison is exact. Add `'fs'` separately if the project also bans that spelling. A default import followed by a member access produces `['default', 'readFileSync']`. The one-segment policy above intentionally excludes it. The path helpers trace same-file ESM value bindings and stop at mutable aliases, dynamic keys, and unsupported destructuring patterns.

## Start from the available node

| Input                                                        | Helper                                | Example result                                                  |
| ------------------------------------------------------------ | ------------------------------------- | --------------------------------------------------------------- |
| An identifier use after `import { run as start } from 'pkg'` | `getImportBinding(sc, id)`            | `importedName` is `'run'`, `localName` is `'start'`             |
| The import specifier itself                                  | `getImportReferences(sc, specifier)`  | Reference occurrences for that binding, excluding shadowed uses |
| A direct call or constructor                                 | `getImportedCallee(sc, node)`         | The imported name and original specifier                        |
| A call through a constant alias                              | `getImportedCalleePath(sc, node)`     | The source and complete path of the callee                      |
| A namespace used as a value                                  | `getImportedExpressionPath(sc, expr)` | The source with an empty path                                   |

Here `sc` is `context.sourceCode`. An empty reference list can also indicate a failed lookup. Verify the binding before offering an import removal. See the [nested path example](./oxlint.md) for a two-segment match.

## Match direct calls and imported arguments separately

Use the shorter lookup when a policy concerns only direct imports. This rule flags calling `legacy` or passing it directly to `register`. A local alias created by assignment stays outside this policy. Use the path helpers above to include it.

```ts
import {
  defineTypedRule,
  getImportBinding,
  getImportedCallee,
} from 'oxlint-plugin-kit'
import type { ImportBinding, ImportedCallee } from 'oxlint-plugin-kit'
import { run } from 'oxlint-plugin-kit/node-tester'

function isLegacy(target: ImportBinding | ImportedCallee | undefined) {
  return target?.source === 'pkg' && target.importedName === 'legacy'
}

const rule = defineTypedRule({
  meta: { messages: { legacy: 'Use the replacement export.' } },
  create({ sourceCode, report }) {
    return {
      CallExpression(node) {
        if (isLegacy(getImportedCallee(sourceCode, node))) {
          report({ node: node.callee, messageId: 'legacy' })
        }
        if (
          node.callee.type !== 'Identifier'
          || node.callee.name !== 'register'
        )
          return
        const arg = node.arguments[0]
        if (arg?.type !== 'Identifier') return
        const binding = getImportBinding(sourceCode, arg)
        if (binding && !binding.typeOnly && isLegacy(binding)) {
          report({ node: arg, messageId: 'legacy' })
        }
      },
    }
  },
})

run({
  name: 'no-direct-legacy',
  rule,
  valid: [
    "import { legacy } from 'pkg'; const alias = legacy; alias()",
    "import { legacy } from 'pkg'; function f(legacy) { register(legacy) }",
  ],
  invalid: [
    {
      code: "import * as api from 'pkg';\napi.legacy()",
      errors: [{ messageId: 'legacy', line: 2, column: 0 }],
    },
    {
      code: "import { legacy as old } from 'pkg';\nregister(old)",
      errors: [{ messageId: 'legacy', line: 2, column: 9 }],
    },
  ],
})
```
