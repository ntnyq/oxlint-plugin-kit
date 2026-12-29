import assert from 'node:assert/strict'
import type { ESTree } from '@oxlint/plugins'
import { expectTypeOf } from 'vitest'
import { defineTypedRule } from '../../src'
import { run } from '../../src/tester/vitest'
import {
  getVueApi,
  isVueApi,
  getDefineExpose,
  getDefineSlots,
  getVueComputedGetter,
  getVueComputedSetter,
  getVueProps,
  getVueEmits,
  getVuePropDefaults,
} from '../../src/vue'

run({
  name: 'Vue API expressions',
  rule: defineTypedRule({
    create({ sourceCode, report }) {
      return {
        ExpressionStatement({ expression }) {
          const name = getVueApi(sourceCode, expression)

          expectTypeOf(name).toEqualTypeOf<string | undefined>()
          assert.equal(isVueApi(sourceCode, expression), name !== undefined)
          assert.equal(isVueApi(sourceCode, expression, 'ref'), name === 'ref')

          if (name) {
            report({ node: expression, message: name })
          }
        },
      }
    },
  }),
  valid: [
    "import Vue from 'vue'; Vue; Vue.ref",
    "import * as v from 'vue'; v; v.ref.call; v[key]; v.ref()",
    "import { ref } from 'other'; ref",
    "import { ref } from 'vue'; function f(ref){ ref }",
    { filename: 'a.ts', code: "import type { ref } from 'vue'; ref" },
  ],
  invalid: [
    {
      filename: 'a.ts',
      code: "import { ref as r } from 'vue'; const a = r; a as any",
      errors: [{ message: 'ref' }],
    },
    {
      code: "import * as v from 'vue'; v['computed']; v.ref",
      errors: [{ message: 'computed' }, { message: 'ref' }],
    },
  ],
})

run({
  name: 'Vue computed functions and script setup declarations',
  rule: defineTypedRule({
    createOnce(context) {
      return {
        CallExpression(node) {
          const { sourceCode } = context
          const getter = getVueComputedGetter(sourceCode, node)
          const setter = getVueComputedSetter(sourceCode, node)
          const slots = getDefineSlots(sourceCode, node)
          const expose = getDefineExpose(sourceCode, node)

          if (getter || setter) {
            context.report({ node, message: `${getter?.type}/${setter?.type}` })
          }

          if (slots) {
            context.report({
              node,
              message: `slots ${slots.typeArgument?.type}`,
            })
          }

          if (expose) {
            context.report({
              node,
              message: `expose ${expose.runtime?.type}/${expose.typeArgument?.type}`,
            })
          }
        },
      }
    },
  }),
  valid: [
    'computed(() => 1); const x = defineExpose({})',
    'function f(){defineSlots(); defineExpose({})}',
    'const defineSlots = f; defineSlots()',
    "import {computed} from 'vue'; computed(...args); computed({ get(){}, ...other }); computed({ get: 1, set: fn })",
  ],
  invalid: [
    {
      filename: 'a.ts',
      code: 'const slots = defineSlots<{ default(): any }>(); defineExpose<Api>({foo} as Api)',
      errors: [
        { message: 'slots TSTypeLiteral' },
        { message: 'expose ObjectExpression/TSTypeReference' },
      ],
    },
    {
      code: 'defineSlots(); defineExpose()',
      errors: [
        { message: 'slots undefined' },
        { message: 'expose undefined/undefined' },
      ],
    },
    {
      code: "import {computed as c} from 'vue'; c(() => 1)",
      errors: [{ message: 'ArrowFunctionExpression/undefined' }],
    },
    {
      filename: 'a.ts',
      code: "import * as v from 'vue'; const set = (x:number) => x; const opts = { get(){ return 1 }, set }; v.computed(opts as any)",
      errors: [{ message: 'FunctionExpression/ArrowFunctionExpression' }],
    },
  ],
})

run({
  name: 'Vue props, defaults and events',
  rule: defineTypedRule({
    create({ sourceCode, report }) {
      function check(
        node: ESTree.CallExpression | ESTree.ExportDefaultDeclaration,
      ) {
        const defaults = getVuePropDefaults(sourceCode, node)

        expectTypeOf(defaults).toEqualTypeOf<
          Map<string, ESTree.Expression> | undefined
        >()

        for (const prop of getVueProps(sourceCode, node) ?? []) {
          expectTypeOf(prop.required).toEqualTypeOf<boolean | undefined>()
          const value = prop.name && defaults?.get(prop.name)

          report({
            node: prop.key,
            message: `${prop.kind} ${prop.name} ${prop.required} ${value ? sourceCode.getText(value) : '-'}`,
          })
        }

        for (const event of getVueEmits(sourceCode, node) ?? []) {
          report({ node: event.key, message: `${event.kind} ${event.name}` })
        }
      }

      return {
        CallExpression: check,
        ExportDefaultDeclaration: check,
      }
    },
  }),
  valid: [
    'function f(){ defineProps(["x"]); defineEmits(["y"]) }',
    'const defineProps = fn; defineProps(["x"])',
    'defineProps(opts); defineEmits([])',
    { filename: 'a.ts', code: 'defineProps<Props>(); defineEmits<Events>()' },
  ],
  invalid: [
    {
      code: "const key = 'title'; defineProps([key,, ...more, unknown]); defineEmits(['save'])",
      errors: [
        { message: 'array title false -' },
        { message: 'array undefined false -' },
        { message: 'array save' },
      ],
    },
    {
      code: "defineProps({ title: String, n: {required:true, default:0}, [key]:{required:flag}, after: {default:0} }); defineEmits({save(){}, 'update:x': null})",
      errors: [
        { message: 'object title false -' },
        { message: 'object n true -' },
        { message: 'object undefined undefined -' },
        { message: 'object after false 0' },
        { message: 'object save' },
        { message: 'object update:x' },
      ],
    },
    {
      filename: 'a.ts',
      code: "withDefaults(defineProps<{title?:string; count:number}>(), {title:'ok'}); defineEmits<{save: [id:number]; cancel: []}>()",
      errors: [
        { message: "type title false 'ok'" },
        { message: 'type count true -' },
        { message: 'type save' },
        { message: 'type cancel' },
      ],
    },
    {
      filename: 'a.ts',
      code: "defineEmits<{(e: 'open' | 'close'): void; (e:'save', id:number):void}>()",
      errors: [
        { message: 'type open' },
        { message: 'type close' },
        { message: 'type save' },
      ],
    },
    {
      filename: 'a.ts',
      code: "defineEmits<(e:'save') => void>()",
      errors: [{ message: 'type save' }],
    },
    {
      code: "export default {props:{name:{default: () => 'x'}}, emits:['close']}",
      errors: [
        { message: "object name false () => 'x'" },
        { message: 'array close' },
      ],
    },
    {
      code: "import {defineComponent as dc} from 'vue'; dc({props:['x'], emits:{done:null}})",
      errors: [{ message: 'array x false -' }, { message: 'object done' }],
    },
  ],
})
