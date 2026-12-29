# Static evaluation

## Require a cancellation signal for immediate jobs

For calls spelled `schedule(delay, options)`, require an explicit `signal` property when the delay is known to be zero. This example checks property presence only. A dynamic value such as `signal: getSignal()` still supplies the property.

```ts
import {
  defineTypedRule,
  getStaticObject,
  getStaticObjectProperty,
  getStaticValue,
} from 'oxlint-plugin-kit'
import type {
  StaticObject,
  StaticObjectProperty,
  StaticValue,
} from 'oxlint-plugin-kit'
import { run } from 'oxlint-plugin-kit/node-tester'

const rule = defineTypedRule({
  meta: {
    messages: {
      missing: 'Provide a signal for an immediate job.',
    },
  },
  create({ sourceCode, report }) {
    return {
      CallExpression(node) {
        if (
          node.callee.type !== 'Identifier'
          || node.callee.name !== 'schedule'
        )
          return
        const [delay, options] = node.arguments
        if (!delay || delay.type === 'SpreadElement') return
        const time: StaticValue | undefined = getStaticValue(delay, sourceCode)
        if (time?.value !== 0) return
        if (!options) {
          report({ node, messageId: 'missing' })
          return
        }
        if (options.type === 'SpreadElement') return
        const object: StaticObject | undefined = getStaticObject(
          options,
          sourceCode,
        )
        const signal: StaticObjectProperty = getStaticObjectProperty(
          object,
          'signal',
        )
        if (signal.kind === 'missing') {
          report({
            node: options,
            messageId: 'missing',
          })
        }
      },
    }
  },
})

run({
  name: 'immediate-job-signal',
  rule,
  valid: [
    'schedule(getDelay(), {})',
    'schedule(10, {})',
    'schedule(0, { signal: getSignal() })',
    'schedule(0, { ...external })',
    'schedule(0, { [key]: true })',
    'schedule(0, { signal, ...external })',
    "const key = 'sig' + 'nal'; schedule(0, { [key]: controller.signal })",
    'schedule(...args)',
  ],
  invalid: [
    {
      code: 'schedule(0)',
      errors: [
        {
          messageId: 'missing',
          line: 1,
          column: 0,
        },
      ],
    },
    {
      code: 'const ms = 1000; schedule(ms - 1000, { retry: true })',
      errors: [
        {
          messageId: 'missing',
        },
      ],
    },
    {
      filename: 'jobs.ts',
      code: 'const base = { retry: true } as const; schedule(0, { ...base })',
      errors: [
        {
          messageId: 'missing',
        },
      ],
    },
  ],
})
```

## Interpret the lookup before reporting

| Expression                | Query             | Result                                                   |
| ------------------------- | ----------------- | -------------------------------------------------------- |
| `void 0`                  | `getStaticValue`  | `{ value: undefined }`, a known primitive                |
| `getDelay()`              | `getStaticValue`  | `undefined`, an unknown result                           |
| `''`                      | `getStaticString` | An empty string, so check against `undefined` explicitly |
| `{ signal, ...external }` | Look up `signal`  | `unknown`, because the spread can overwrite the value    |
| `{ ...external, signal }` | Look up `signal`  | `known`, with the final property node                    |
| `{ retry: true }`         | Look up `signal`  | `missing`, because all keys are known                    |

Pass `sourceCode` to follow eligible earlier constants. Use `getConstInitializer` for one initializer or `resolveExpression` for an alias chain when the syntax itself matters. Resolution may stop at an identifier. Keep diagnostics at the original use site.

A known result can still have side effects. Check `hasSideEffect` and the surrounding evaluation order before proposing a [fix](./fixes.md).
