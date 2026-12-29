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
