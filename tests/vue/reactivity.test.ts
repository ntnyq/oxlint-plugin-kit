import assert from 'node:assert/strict'
import type { ESTree } from '@oxlint/plugins'
import { expectTypeOf } from 'vitest'
import { defineTypedRule } from '../../src'
import { run } from '../../src/tester/vitest'
import {
  getVueRefSource,
  getVueWatchSources,
  isVueApi,
  isVueApiCall,
  isVueComputedCall,
  isVueLifecycleHookCall,
  isVueReactiveCall,
  isVueRef,
  isVueRefCall,
  isVueRefValue,
  isVueWatchCall,
} from '../../src/vue'

run({
  name: 'Vue call categories and export filters',
  rule: defineTypedRule({
    create({ sourceCode, report }) {
      const names = ['ref', 'shallowRef'] as const

      return {
        CallExpression(node) {
          const matches = isVueApi(sourceCode, node.callee, names)

          assert.equal(isVueApi(sourceCode, node.callee, ...names), matches)
          assert.equal(isVueApiCall(sourceCode, node, names), matches)
          assert.equal(isVueApiCall(sourceCode, node, ...names), matches)
          assert.equal(isVueApi(sourceCode, node.callee, []), false)
          assert.equal(isVueApiCall(sourceCode, node, []), false)

          const groups = [
            matches && 'basic',
            isVueRefCall(sourceCode, node) && 'ref',
            isVueReactiveCall(sourceCode, node) && 'reactive',
            isVueComputedCall(sourceCode, node) && 'computed',
            isVueWatchCall(sourceCode, node) && 'watch',
            isVueLifecycleHookCall(sourceCode, node) && 'hook',
          ].filter(Boolean)

          if (groups.length) {
            report({ node, message: groups.join(' ') })
          }
        },
      }
    },
  }),
  valid: [
    "import { ref, watch } from 'other'; ref(); watch()",
    "import { ref } from 'vue'; function f(ref) { ref() }",
    "import * as v from 'vue'; v.toRefs(); v.readonly(); v.onScopeDispose(); v.onWatcherCleanup(); v.onCustom(); v.watchOnce()",
    {
      filename: 'a.ts',
      code: "import type { computed } from 'vue'; computed()",
    },
  ],
  invalid: [
    {
      filename: 'a.ts',
      code: "import { ref as r } from 'vue'; import * as v from 'vue'; const make = v.shallowRef; r<number>(); make(); v['computed']()",
      errors: [
        { message: 'basic ref' },
        { message: 'basic ref' },
        { message: 'computed' },
      ],
    },
    ...Object.entries({
      ref: ['customRef', 'toRef', 'useTemplateRef'],
      reactive: ['reactive', 'shallowReactive'],
      watch: ['watch', 'watchEffect', 'watchSyncEffect', 'watchPostEffect'],
      hook: [
        'onMounted',
        'onBeforeMount',
        'onUpdated',
        'onBeforeUpdate',
        'onUnmounted',
        'onBeforeUnmount',
        'onActivated',
        'onDeactivated',
        'onRenderTracked',
        'onRenderTriggered',
        'onErrorCaptured',
        'onServerPrefetch',
      ],
    }).map(([message, names]) => ({
      code:
        "import * as v from 'vue'; "
        + names.map(name => `v.${name}()`).join('; '),
      errors: names.map(() => ({
        message,
      })),
    })),
  ],
})

run({
  name: 'Vue ref origins and value accesses',
  rule: defineTypedRule({
    createOnce(context) {
      return {
        ExpressionStatement({ expression }) {
          const { sourceCode } = context
          const source = getVueRefSource(sourceCode, expression)

          expectTypeOf(source).toEqualTypeOf<
            ESTree.CallExpression | undefined
          >()
          assert.equal(isVueRef(sourceCode, expression), source !== undefined)

          if (source) {
            context.report({
              node: expression,
              message: sourceCode.getText(source),
            })
          }

          if (isVueRefValue(sourceCode, expression)) {
            context.report({ node: expression, message: 'value' })
          }
        },
      }
    },
  }),
  valid: [
    "import {ref} from 'other'; const x = ref(); x; x.value",
    "import {ref, reactive, toRefs} from 'vue'; let x = ref(); x.value; reactive({}).value; toRefs(obj); const {y} = toRefs(obj); y.value",
    "import {ref} from 'vue'; const x = ref(); x[key]; x.other; x.value.value; function f(x){ x.value }",
    "import {ref} from 'vue'; a.value; const a = ref(); const b = b; b.value",
  ],
  invalid: [
    {
      filename: 'a.ts',
      code: "import {ref as r} from 'vue'; const x = r(1); const y = x as Ref; const key = 'value'; x; y!; y[key]; x?.value; function f(){ y.value }",
      errors: ['r(1)', 'r(1)', 'value', 'value', 'value'].map(message => ({
        message,
      })),
    },
    {
      code: "import * as v from 'vue'; const c = v.computed(fn); c; c['value']; v.toRef(obj, key).value; v.shallowRef()",
      errors: ['v.computed(fn)', 'value', 'value', 'v.shallowRef()'].map(
        message => ({
          message,
        }),
      ),
    },
  ],
})

run({
  name: 'explicit Vue watch sources',
  rule: defineTypedRule({
    create({ sourceCode, report }) {
      return {
        CallExpression(node) {
          const sources = getVueWatchSources(sourceCode, node)

          expectTypeOf(sources).toEqualTypeOf<ESTree.Expression[] | undefined>()

          if (sources) {
            report({
              node,
              message: JSON.stringify(
                sources.map(source => sourceCode.getText(source)),
              ),
            })
          }
        },
      }
    },
  }),
  valid: [
    'watch(x, cb)',
    "import * as v from 'vue'; v.watchEffect(fn); v.watchPostEffect(fn); v.watchSyncEffect(fn); v.watch(); v.watch(...args); v.watch([x,,y], cb); v.watch([x,...rest], cb)",
  ],
  invalid: [
    {
      filename: 'a.ts',
      code: "import {watch as observe, ref} from 'vue'; const x = ref(1); const list = [x, () => y.z] as const; observe(list, cb, options); observe(x, cb); observe([], cb)",
      errors: [
        { message: '["x","() => y.z"]' },
        { message: '["x"]' },
        { message: '[]' },
      ],
    },
    {
      code: "import * as v from 'vue'; v.watch(() => x.value, cb); v.watch([a,b,a], cb)",
      errors: [{ message: '["() => x.value"]' }, { message: '["a","b","a"]' }],
    },
  ],
})
