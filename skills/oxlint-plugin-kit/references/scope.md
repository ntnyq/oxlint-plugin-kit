# Scope and binding identity

## Detect a request captured by a deferred callback

A project uses `defer(callback)` to enqueue work. Its inline callbacks must not read the surrounding `request` binding. A callback parameter also named `request` is independent. This example treats every direct call spelled `defer` as the scheduling API. For a specific library, [check its import](./imports.md) first.

Find the visible binding at the call site. Compare that variable by identity with the resolved reads captured by the callback. Report just the first such read per callback.

```ts
import {
  defineTypedRule,
  findVariable,
  getCapturedReferences,
  unwrapExpression,
} from 'oxlint-plugin-kit'
import { run } from 'oxlint-plugin-kit/node-tester'

const rule = defineTypedRule({
  meta: { messages: { capture: 'Pass the request data explicitly.' } },
  create({ sourceCode, report }) {
    return {
      CallExpression(node) {
        if (node.callee.type !== 'Identifier' || node.callee.name !== 'defer')
          return
        const first = node.arguments[0]
        if (!first || first.type === 'SpreadElement') return
        const fn = unwrapExpression(first)
        if (
          fn.type !== 'ArrowFunctionExpression'
          && fn.type !== 'FunctionExpression'
        )
          return

        const request = findVariable(sourceCode.getScope(node), 'request')
        if (!request?.defs.length) return
        const read = getCapturedReferences(fn, sourceCode).find(
          ref => ref.resolved === request,
        )
        if (read) report({ node: read.identifier, messageId: 'capture' })
      },
    }
  },
})

run({
  name: 'no-deferred-request-read',
  rule,
  valid: [
    'function f(request) { defer(request => request.id) }',
    'function f(request) { defer(() => other.request) }',
    'let request; defer(() => { request = null })',
    'defer(() => request.id)',
    {
      filename: 'types.ts',
      code: 'const request = {}; defer((copy: typeof request) => copy)',
    },
  ],
  invalid: [
    {
      code: 'const request = {}; defer(() => request.id + request.path)',
      errors: [{ messageId: 'capture', line: 1, column: 32 }],
    },
    {
      filename: 'nested.ts',
      code: 'function f(request: Request) { defer((function () { return () => request.url }) as Job) }',
      errors: [{ messageId: 'capture' }],
    },
  ],
})
```

A nested closure can still read a binding outside the inspected callback. Type queries, write-only assignments, and unresolved names contribute no captured reads. A compound assignment such as `request.count++` reads the request object.

## Choose the lookup direction

| Starting point            | Lookup                                               | Interpretation                                                  |
| ------------------------- | ---------------------------------------------------- | --------------------------------------------------------------- |
| A scope and a spelling    | `findVariable(sourceCode.getScope(node), 'request')` | Nearest binding visible at that position                        |
| A specific identifier use | `findReference(sourceCode, id)`                      | The occurrence's read and write flags and its resolved variable |
| A function node           | `getCapturedReferences(fn, sourceCode)`              | Individual reads of bindings declared outside that function     |
| A possible global         | `isGlobalIdentifier(id, sourceCode, 'fetch')`        | A resolved global, excluding shadowing parameters and imports   |

An identifier in a declaration or a property key may have no reference. An unresolved use can have a reference whose `resolved` is null. Check for a real binding before comparing identities. Use `getGlobalName` for aliases and global object members when those forms are in scope.

## Distinguish direct global calls from aliases

Use a direct identifier check for a spelling-specific diagnostic. Resolve the global name for other calls, including aliases and static members. This project counts undeclared references as globals and accepts only `globalThis` as a global object. A parameter named `fetch` still shadows the global.

```ts
import {
  defineTypedRule,
  getGlobalName,
  isGlobalIdentifier,
} from 'oxlint-plugin-kit'
import type { GlobalNameOptions } from 'oxlint-plugin-kit'
import { run } from 'oxlint-plugin-kit/node-tester'

const globals: GlobalNameOptions = {
  allowUnresolved: true,
  globalObjects: ['globalThis'],
}

const rule = defineTypedRule({
  meta: {
    messages: {
      direct: 'Use client.get instead of fetch.',
      indirect: 'Avoid indirect calls to global fetch.',
    },
  },
  create({ sourceCode, report }) {
    return {
      CallExpression({ callee }) {
        if (isGlobalIdentifier(callee, sourceCode, 'fetch', globals)) {
          report({ node: callee, messageId: 'direct' })
        } else if (getGlobalName(callee, sourceCode, globals) === 'fetch') {
          report({ node: callee, messageId: 'indirect' })
        }
      },
    }
  },
})

run({
  name: 'no-global-fetch',
  rule,
  valid: [
    'function load(fetch) { fetch(url) }',
    'client.fetch(url)',
    'window.fetch(url)',
  ],
  invalid: [
    {
      code: 'fetch(url)',
      errors: [{ messageId: 'direct', line: 1, column: 0 }],
    },
    {
      code: 'const load = globalThis.fetch;\nload(url)',
      errors: [{ messageId: 'indirect', line: 2, column: 0 }],
    },
  ],
})
```

## Find dependencies inside a configuration object

Use `getReferencesInRange` with a node, token or pair of offsets to include nested callbacks. Invalid ranges return an empty array. It returns every fully contained occurrence in source order. Filter writes and compare bindings when shadowing matters. This example flags reads of an unresolved project global.

```ts
import { defineTypedRule, getReferencesInRange } from 'oxlint-plugin-kit'
import { run } from 'oxlint-plugin-kit/node-tester'

const rule = defineTypedRule({
  meta: { messages: { implicit: 'Pass settings explicitly.' } },
  create({ sourceCode, report }) {
    return {
      VariableDeclarator(node) {
        if (node.init?.type !== 'ObjectExpression') return
        for (const ref of getReferencesInRange(sourceCode, node.init)) {
          if (
            ref.isRead()
            && !ref.resolved
            && ref.identifier.name === 'settings'
          ) {
            report({ node: ref.identifier, messageId: 'implicit' })
          }
        }
      },
    }
  },
})

run({
  name: 'explicit-settings',
  rule,
  valid: [
    'const obj = { run: settings => settings.port }',
    'const obj = { settings: 1 }',
  ],
  invalid: [
    {
      code: 'const obj = { run: () => settings.port }',
      errors: [{ messageId: 'implicit' }],
    },
  ],
})
```

## Count direct dependencies of an initializer

Use `getNodeDependencies` to count distinct external bindings. Pass the whole declarator so the deferred function check sees an arrow initializer. `NodeDependenciesOptions.includeDeferred` defaults to true. Disable it to skip stored closures and generator bodies while retaining immediate calls and callbacks that may run synchronously. JSX component tags contribute their resolved bindings. Skip erased type syntax but retain runtime decorator expressions. In TypeScript with legacy decorators, `@d<T>(token) declare [key]: T` and the corresponding abstract field read `d`, `token` and `key`. The decorator needs the key at runtime. An undecorated `declare [key]: T` adds no dependency. Parameter decorators count at class definition even when the method body is deferred.

```ts
import { defineTypedRule, getNodeDependencies } from 'oxlint-plugin-kit'
import type { NodeDependenciesOptions } from 'oxlint-plugin-kit'
import { run } from 'oxlint-plugin-kit/node-tester'

const options: NodeDependenciesOptions = { includeDeferred: false }
const rule = defineTypedRule({
  meta: { messages: { many: 'This initializer reads multiple bindings.' } },
  create({ report, sourceCode }) {
    return {
      VariableDeclarator(node) {
        if (node.id.type !== 'Identifier' || !node.init) return
        if (getNodeDependencies(node, sourceCode, options).length > 1) {
          report({ node: node.init, messageId: 'many' })
        }
      },
    }
  },
})

run({
  name: 'limit-direct-reads',
  rule,
  valid: [
    'const a = 1, b = a, x = b + b',
    'const a = 1, b = 2, x = () => a + b',
    'const a = 1, b = 2, x = (function* () { yield a + b })()',
    'const a = 1, b = 2, x = (0, (() => a + b).call)(null)',
    {
      filename: 'erased.ts',
      code: "import { key, other } from 'pkg'; const C = class { declare [key]: string; declare [other]: string }",
    },
    {
      filename: 'view.tsx',
      code: "import * as UI from 'ui'; const x = <UI.Button />",
    },
    { filename: 'value.ts', code: 'const a = 1, b = 2, x: typeof a = b' },
  ],
  invalid: [
    {
      filename: 'view.tsx',
      code: "import * as UI from 'ui'; const label = 'OK'; const x = <UI.Button>{label}</UI.Button>",
      errors: [{ messageId: 'many' }],
    },
    {
      filename: 'computed.ts',
      code: "import { d, key } from 'pkg'; const C = class { @d declare [key]: string }",
      errors: [{ messageId: 'many' }],
    },
    {
      filename: 'wrapped.ts',
      code: 'const a = 1, b = 2, x = ((() => a + b)?.apply!)(null, [])',
      errors: [{ messageId: 'many' }],
    },
    {
      code: 'const a = 1, b = 2, x = (() => a + b).call`tag`',
      errors: [{ messageId: 'many' }],
    },
    {
      filename: 'decorated.ts',
      code: "import { d, token, type T } from 'pkg'; const C = class { @d<T>(token) declare field: T }",
      errors: [{ messageId: 'many' }],
    },
    {
      code: 'const a = 1, b = 2, x = ((() => a + b)?.call)(null)',
      errors: [{ messageId: 'many' }],
    },
    {
      code: 'const a = 1, b = 2, x = (() => a + b)`tag`',
      errors: [{ messageId: 'many' }],
    },
    {
      code: 'const a = 1, b = 2, x = (() => a + b).apply(null, [])',
      errors: [{ messageId: 'many' }],
    },
    {
      code: 'const a = 1, b = 2, x = (() => a + b)()',
      errors: [{ messageId: 'many' }],
    },
  ],
})
```
