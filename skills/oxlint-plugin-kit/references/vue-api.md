# Vue API references and calls

## Separate callback references from invocations

This project centralizes state factories and lifecycle registration. It reports an individual ref factory passed as a callback and a lifecycle hook invoked directly. The built-in name lists are readonly filters. Import resolution still determines whether the expression refers to Vue.

```ts
import { defineTypedRule } from 'oxlint-plugin-kit'
import { run } from 'oxlint-plugin-kit/node-tester'
import {
  BUILT_IN_VUE_LIFECYCLE_HOOKS,
  BUILT_IN_VUE_REF_APIS,
  getVueApi,
  getVueApiCall,
  isVueApi,
  isVueApiCall,
} from 'oxlint-plugin-kit/vue'

const rule = defineTypedRule({
  meta: {
    messages: {
      factory: 'Wrap {{ name }} in a factory.',
      hook: 'Move {{ name }} into the shared lifecycle helper.',
    },
  },
  create({ sourceCode, report }) {
    return {
      CallExpression(node) {
        if (isVueApiCall(sourceCode, node, BUILT_IN_VUE_LIFECYCLE_HOOKS)) {
          const name = getVueApiCall(sourceCode, node)
          if (name)
            report({ node: node.callee, messageId: 'hook', data: { name } })
        }
        if (
          node.callee.type !== 'Identifier'
          || node.callee.name !== 'register'
        )
          return
        const arg = node.arguments[0]
        if (!arg || arg.type === 'SpreadElement') return
        if (!isVueApi(sourceCode, arg, BUILT_IN_VUE_REF_APIS)) return
        const name = getVueApi(sourceCode, arg)
        if (name) report({ node: arg, messageId: 'factory', data: { name } })
      },
    }
  },
})

run({
  name: 'review-vue-apis',
  rule,
  valid: [
    "import { ref } from 'vue'; register(() => ref(0))",
    "import { ref } from 'other'; register(ref)",
    "import { onMounted } from 'vue'; function f(onMounted) { onMounted(init) }",
  ],
  invalid: [
    {
      code: "import { ref as make } from 'vue';\nregister(make)",
      errors: [
        { messageId: 'factory', data: { name: 'ref' }, line: 2, column: 9 },
      ],
    },
    {
      code: "import * as Vue from 'vue';\nVue.onMounted(init)",
      errors: [
        { messageId: 'hook', data: { name: 'onMounted' }, line: 2, column: 0 },
      ],
    },
  ],
})
```

The predicates accept a single export name, a list or several names. If a rule already needs the export name for a message, it can instead call the getter once and compare the result against its allowed names. For a top-level compiler macro, the call getter yields `undefined` even when the callee resolves to a same-name Vue import.

## Convert event and registration names

Use the string helpers after extracting a static name. For example, turn a kebab-case registration into a PascalCase identifier or classify a listener derived from a declared event.

```ts
import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  camelize,
  capitalize,
  hyphenate,
  isModelListener,
  isOn,
  toHandlerKey,
} from 'oxlint-plugin-kit/vue'

test('component names and event listeners', () => {
  const component = capitalize(camelize('user-card'))
  assert.equal(component, 'UserCard')
  assert.equal(hyphenate(component), 'user-card')
  assert.equal(hyphenate('XMLView'), 'x-m-l-view')

  const listener = toHandlerKey('update:title')
  assert.equal(listener, 'onUpdate:title')
  assert.equal(isOn(listener), true)
  assert.equal(isModelListener(listener), true)
  assert.equal(isModelListener(toHandlerKey('save')), false)
  assert.equal(isOn('onclick'), false)
})
```
