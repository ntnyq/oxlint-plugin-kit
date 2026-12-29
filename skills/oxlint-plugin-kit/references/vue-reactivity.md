# Vue reactivity

## Flag a ref value passed directly to watch

`watch(count.value, render)` evaluates the member before calling Vue. To observe the ref, pass `count` or a getter. Report the source expression so the author can choose which dependency to track. Avoid an automatic rewrite because the current value could itself be reactive.

`getVueWatchSources` resolves Vue imports and expands a literal source array or a resolvable alias. It preserves the original elements, so a getter stays a function. A spread or hole makes the list uncertain. Effect variants such as `watchEffect` have no explicit source list. Both cases yield `undefined`.

```ts
import { defineTypedRule } from 'oxlint-plugin-kit'
import { run } from 'oxlint-plugin-kit/node-tester'
import { getVueWatchSources, isVueRefValue } from 'oxlint-plugin-kit/vue'

const rule = defineTypedRule({
  meta: {
    messages: { snapshot: 'Pass the ref or a getter to watch.' },
  },
  create({ sourceCode, report }) {
    return {
      CallExpression(node) {
        for (const source of getVueWatchSources(sourceCode, node) ?? []) {
          if (isVueRefValue(sourceCode, source)) {
            report({ node: source, messageId: 'snapshot' })
          }
        }
      },
    }
  },
})

const setup = "import { ref, watch as observe } from 'vue'; const n = ref(0);\n"

run({
  name: 'no-ref-value-watch-source',
  rule,
  valid: [
    setup + 'observe([n, () => n.value], render)',
    setup + 'function f(observe) { observe(n.value, render) }',
    setup + 'observe([n.value, ...more], render)',
    setup + 'observe(other.value, render)',
  ],
  invalid: [
    {
      code: setup + 'observe(n.value, render)',
      errors: [{ messageId: 'snapshot', line: 2, column: 8 }],
    },
    {
      filename: 'counter.ts',
      code: [
        "import * as Vue from 'vue'",
        'const total = Vue.computed(() => 42)',
        'const alias = total as typeof total',
        "Vue.watch([alias['value'], total], render)",
      ].join('\n'),
      errors: [{ messageId: 'snapshot', line: 4, column: 11 }],
    },
  ],
})
```

## Trace a value back to its factory

For a write rule, visit `MemberExpression` and combine `isVueRefValue(sourceCode, node)` with [isWriteTarget(node)](./ast.md). After excluding `Super`, pass `node.object` to `getVueRefSource(sourceCode, node.object)`. For the alias above this returns the original `Vue.computed` call.

- Use `isVueRefCall` for individual factories such as `ref` and `toRef`. Use `isVueRef` on expressions to include computed refs and const aliases. Mutable bindings and destructured results of `toRefs` remain unresolved.
- For a computed call, inspect `getVueComputedGetter(sourceCode, call)` and `getVueComputedSetter(sourceCode, call)`. A missing setter can also mean the function could not be resolved. For a getter-only rule, check for a function argument explicitly.
- Use `isVueReactiveCall` for reactive objects, `isVueWatchCall` for the full watch family, and `isVueLifecycleHookCall` for hook registrations. To select specific exports, use a filter such as `isVueApiCall(sourceCode, node, ['onMounted', 'onUpdated'])`.

## Review state creation inside lifecycle hooks

Find the nearest enclosing call to limit the rule to direct calls in an inline hook body. Nested callback boundaries require an additional execution-owner check. The policy covers individual refs, reactive objects, computed values and watchers. A computed value with a resolvable setter gets a separate diagnostic.

```ts
import {
  defineTypedRule,
  findAncestor,
  getExecutionOwner,
} from 'oxlint-plugin-kit'
import { run } from 'oxlint-plugin-kit/node-tester'
import {
  getVueComputedGetter,
  getVueComputedSetter,
  isVueComputedCall,
  isVueLifecycleHookCall,
  isVueReactiveCall,
  isVueRefCall,
  isVueWatchCall,
} from 'oxlint-plugin-kit/vue'

const rule = defineTypedRule({
  meta: {
    messages: {
      state: 'Initialize reactive state in setup.',
      writable: 'Move this writable computed into setup.',
      watch: 'Register the watcher in setup.',
    },
  },
  create({ sourceCode, report }) {
    return {
      CallExpression(node) {
        const hook = findAncestor(node, 'CallExpression')
        if (!hook || !isVueLifecycleHookCall(sourceCode, hook)) return
        const callback = hook.arguments[0]
        if (
          !callback
          || (callback.type !== 'ArrowFunctionExpression'
            && callback.type !== 'FunctionExpression')
        )
          return
        if (getExecutionOwner(node) !== callback) return
        if (isVueWatchCall(sourceCode, node)) {
          report({ node, messageId: 'watch' })
        } else if (
          isVueRefCall(sourceCode, node)
          || isVueReactiveCall(sourceCode, node)
        ) {
          report({ node, messageId: 'state' })
        } else if (
          isVueComputedCall(sourceCode, node)
          && getVueComputedGetter(sourceCode, node)
        ) {
          report({
            node,
            messageId: getVueComputedSetter(sourceCode, node)
              ? 'writable'
              : 'state',
          })
        }
      },
    }
  },
})

const vue = "import * as v from 'vue';\n"
run({
  name: 'review-hook-state',
  rule,
  valid: [
    vue + 'v.ref(0)',
    vue + 'v.onMounted(() => () => v.ref(0))',
    vue + 'v.onMounted(() => ref(0))',
    vue + 'other(() => v.reactive({}))',
  ],
  invalid: [
    {
      code: vue + 'v.onMounted(() => v.ref(0))',
      errors: [{ messageId: 'state', line: 2, column: 18 }],
    },
    {
      code: vue + 'v.onMounted(() => v.reactive({}))',
      errors: [{ messageId: 'state' }],
    },
    {
      code: vue + 'v.onMounted(() => v.watchEffect(render))',
      errors: [{ messageId: 'watch' }],
    },
    {
      code:
        vue
        + 'v.onMounted(() => v.computed({ get: () => 1, set: x => save(x) }))',
      errors: [{ messageId: 'writable' }],
    },
  ],
})
```

## Distinguish exposing a ref from exposing its current value

This project uses a macro to expose component state. Report snapshots of known refs and ask for a review of bare identifiers with unknown origins. Trace the receiver to its original factory for the diagnostic. The macro predicate excludes locally shadowed functions.

```ts
import { defineTypedRule } from 'oxlint-plugin-kit'
import { run } from 'oxlint-plugin-kit/node-tester'
import {
  getVueApiCall,
  getVueRefSource,
  isVueCompilerMacro,
  isVueRef,
  isVueRefValue,
} from 'oxlint-plugin-kit/vue'

const rule = defineTypedRule({
  meta: {
    messages: {
      review: 'Verify that count is a ref.',
      snapshot: 'Expose the {{ factory }} result directly.',
    },
  },
  create({ sourceCode, report }) {
    return {
      CallExpression(node) {
        if (!isVueCompilerMacro(sourceCode, node, 'defineExpose')) return
        const object = node.arguments[0]
        if (object?.type !== 'ObjectExpression') return
        for (const prop of object.properties) {
          if (
            prop.type !== 'Property'
            || prop.computed
            || prop.key.type !== 'Identifier'
            || prop.key.name !== 'count'
          )
            continue
          const value = prop.value
          if (value.type === 'Identifier') {
            if (!isVueRef(sourceCode, value))
              report({ node: value, messageId: 'review' })
            continue
          }
          if (
            value.type !== 'MemberExpression'
            || value.object.type === 'Super'
            || !isVueRefValue(sourceCode, value)
          )
            continue
          const source = getVueRefSource(sourceCode, value.object)
          const factory = source && getVueApiCall(sourceCode, source)
          if (factory)
            report({ node: value, messageId: 'snapshot', data: { factory } })
        }
      },
    }
  },
})

const setup = "import { ref as make } from 'vue'; const count = make(0);\n"
run({
  name: 'expose-count-ref',
  rule,
  valid: [
    setup + 'defineExpose({ count })',
    setup + 'defineExpose({ count: other.value })',
  ],
  invalid: [
    {
      code: 'defineExpose({ count: external })',
      errors: [{ messageId: 'review' }],
    },
    {
      code: setup + 'const alias = count; defineExpose({ count: alias.value })',
      errors: [
        {
          messageId: 'snapshot',
          data: { factory: 'ref' },
          line: 2,
          column: 43,
        },
      ],
    },
  ],
})
```
