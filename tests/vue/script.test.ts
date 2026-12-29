import assert from 'node:assert/strict'
import type { ESTree } from '@oxlint/plugins'
import { expect, expectTypeOf, it } from 'vitest'
import { defineTypedRule } from '../../src'
import { run } from '../../src/tester/vitest'
import {
  BUILT_IN_VUE_LIFECYCLE_HOOKS,
  BUILT_IN_VUE_MACROS,
  BUILT_IN_VUE_REF_APIS,
  getDefineEmits,
  getDefineModel,
  getDefineProps,
  getVueApiCall,
  getVueCompilerMacro,
  getVueComponentOptions,
  isVueApiCall,
  isVueCompilerMacro,
  isVueFile,
} from '../../src/vue'
import type { VueCompilerMacro } from '../../src/vue'

it('exports built-in Vue names as readonly tuples', () => {
  expectTypeOf<
    (typeof BUILT_IN_VUE_MACROS)[number]
  >().toEqualTypeOf<VueCompilerMacro>()
  expect(BUILT_IN_VUE_MACROS).toContain('withDefaults')
  expect(BUILT_IN_VUE_REF_APIS).toContain('useTemplateRef')
  expect(BUILT_IN_VUE_REF_APIS).not.toContain('computed')
  expect(BUILT_IN_VUE_LIFECYCLE_HOOKS).toContain('onMounted')
})

it('checks the filename suffix', () => {
  expect(isVueFile('src/App.vue')).toBe(true)
  expect(isVueFile('src/App.vue.ts')).toBe(false)
  expect(isVueFile('<input>')).toBe(false)
})

run({
  name: 'Vue API imports',
  rule: defineTypedRule({
    createOnce(context) {
      return {
        CallExpression(node) {
          const api = getVueApiCall(context.sourceCode, node)

          assert.equal(
            isVueApiCall(context.sourceCode, node),
            api !== undefined,
          )
          assert.equal(
            isVueApiCall(context.sourceCode, node, 'ref'),
            api === 'ref',
          )

          if (api) {
            context.report({ node, message: api })
          }
        },
      }
    },
  }),
  valid: [
    "import { defineProps } from 'vue'; defineProps(['title'])",
    "import { ref } from 'other'; ref()",
    "import { ref } from 'vue'; function f(ref) { ref() }",
    "import * as Vue from 'vue'; Vue.ref.call(null); Vue[key]()",
    "import Vue from 'vue'; Vue(); Vue.ref()",
    { filename: 'test.ts', code: "import type { ref } from 'vue'; ref()" },
  ],
  invalid: [
    {
      code: "import * as Vue from 'vue'; Vue?.ref?.(); Vue['wat' + 'ch']()",
      errors: [{ message: 'ref' }, { message: 'watch' }],
    },
    {
      code: "import { ref } from 'vue'; const a = ref; const b = a; b()",
      errors: [{ message: 'ref' }],
    },
    {
      code: "import { defineProps as props } from 'vue'; props()",
      errors: [{ message: 'defineProps' }],
    },
    {
      code: "import { ref as r, watch } from 'vue'; r(0); watch()",
      errors: [{ message: 'ref' }, { message: 'watch' }],
    },
    {
      code: "import * as Vue from 'vue'; const { computed: c } = Vue; c(); Vue['ref']()",
      errors: [{ message: 'computed' }, { message: 'ref' }],
    },
  ],
})

run({
  name: 'Vue compiler macros',
  rule: defineTypedRule({
    create({ sourceCode, report }) {
      return {
        CallExpression(node) {
          const macro = getVueCompilerMacro(sourceCode, node)

          expectTypeOf(macro).toEqualTypeOf<VueCompilerMacro | undefined>()
          assert.equal(
            isVueCompilerMacro(sourceCode, node),
            macro !== undefined,
          )
          assert.equal(
            isVueCompilerMacro(sourceCode, node, 'defineModel'),
            macro === 'defineModel',
          )

          if (macro) {
            report({ node, message: macro })
          }
        },
      }
    },
  }),
  valid: [
    "import { defineProps as props, ref as defineModel } from 'vue'; props(); defineModel()",
    "import { defineEmits as defineProps } from 'vue'; defineProps()",
    'const options = defineOptions({}); const exposed = defineExpose({})',
    'withDefaults(foo(), {}); withDefaults(defineEmits(), {})',
    'withDefaults(defineProps()); withDefaults(defineProps(), ...args)',
    'const defineProps = f; withDefaults(defineProps(), {})',
    {
      filename: 'test.ts',
      code: 'withDefaults(defineProps<Props>() as Props, {})',
    },
    'function defineProps() {} defineProps()',
    "import { defineEmits } from 'other'; defineEmits()",
    'function f() { defineModel() }',
    'if (ok) { defineSlots() }',
    'defineExpose?.({}); Vue.defineProps(); foo(defineProps())',
    'const withDefaults = f; withDefaults(defineProps(), {})',
    'withDefaults(other(), defineProps())',
    'withDefaults?.(defineProps(), {})',
    'export const model = defineModel()',
    'const props = wrap(withDefaults(defineProps(), {}))',
  ],
  invalid: [
    {
      code: "import { defineProps, withDefaults } from 'vue'; withDefaults(defineProps(), {})",
      errors: [{ message: 'withDefaults' }, { message: 'defineProps' }],
    },
    {
      filename: 'test.ts',
      code: "import type { defineProps } from './types'; import { type defineEmits } from 'vue'; defineProps(); defineEmits()",
      errors: [{ message: 'defineProps' }, { message: 'defineEmits' }],
    },
    {
      code: 'defineExpose({}); defineOptions({}); const slots = defineSlots()',
      errors: [
        { message: 'defineExpose' },
        { message: 'defineOptions' },
        { message: 'defineSlots' },
      ],
    },
    {
      code: 'const {x} = withDefaults(defineProps(), {}); defineEmits(); defineModel()',
      errors: [
        { message: 'withDefaults' },
        { message: 'defineProps' },
        { message: 'defineEmits' },
        { message: 'defineModel' },
      ],
    },
  ],
})

run({
  name: 'Vue declarations',
  config: { languageOptions: { parserOptions: { lang: 'ts' } } },
  rule: defineTypedRule({
    create({ sourceCode, report }) {
      return {
        CallExpression(node) {
          const props = getDefineProps(sourceCode, node)
          const emits = getDefineEmits(sourceCode, node)
          const model = getDefineModel(sourceCode, node)

          expectTypeOf(props?.runtime).toEqualTypeOf<
            ESTree.Expression | undefined
          >()
          expectTypeOf(emits?.typeArgument).toEqualTypeOf<
            ESTree.TSType | undefined
          >()
          const parts = props
            ? ['props', props.runtime, props.typeArgument, props.defaults]
            : emits
              ? ['emits', emits.runtime, emits.typeArgument]
              : model
                ? [
                    model.name,
                    model.options,
                    model.typeArgument,
                    model.modifiersType,
                  ]
                : undefined

          if (parts) {
            report({
              node,
              message: parts
                .map(part =>
                  typeof part === 'string'
                    ? part
                    : part
                      ? sourceCode.getText(part)
                      : '-',
                )
                .join('|'),
            })
          }
        },
      }
    },
  }),
  valid: [
    'defineModel(...args)',
    'withDefaults(defineProps<Props>() as Props, { x: 1 })',
    'withDefaults(defineEmits(), {})',
    'function f() { defineProps(); defineModel(); defineEmits() }',
  ],
  invalid: [
    {
      code: 'interface Props { x?: number }; const props = withDefaults(defineProps<Props>(), { x: 1 })',
      errors: [{ message: 'props|-|Props|{ x: 1 }' }],
    },
    {
      code: 'const { x = 1 } = defineProps<{ x?: number }>()',
      errors: [{ message: 'props|-|{ x?: number }|-' }],
    },
    {
      code: "defineModel('', a); defineModel('modelValue', b); defineModel('title' as const, opts as Options)",
      errors: [
        { message: '|a|-|-' },
        { message: 'modelValue|b|-|-' },
        { message: 'title|opts|-|-' },
      ],
    },
    {
      code: "defineProps({ x: String } as const); defineEmits(['ok'])",
      errors: [
        { message: 'props|{ x: String }|-|-' },
        { message: "emits|['ok']|-" },
      ],
    },
    {
      code: 'const emit = defineEmits<{ ok: [] }>()!',
      errors: [{ message: 'emits|-|{ ok: [] }' }],
    },
    {
      code: "defineModel(); defineModel<number>({ required: true }); defineModel<string, Mod>('title', opts)",
      errors: [
        { message: 'modelValue|-|-|-' },
        { message: 'modelValue|{ required: true }|number|-' },
        { message: 'title|opts|string|Mod' },
      ],
    },
    {
      code: 'const props = withDefaults(defineProps<Props>(), defaults as const) satisfies Props',
      errors: [{ message: 'props|-|Props|defaults' }],
    },
    {
      code: "defineModel('title', ...args); defineProps(...args); defineEmits(...args)",
      errors: [
        { message: 'title|-|-|-' },
        { message: 'props|-|-|-' },
        { message: 'emits|-|-' },
      ],
    },
    { code: 'defineModel(`count`)', errors: [{ message: 'count|-|-|-' }] },
  ],
})

run({
  name: 'Vue component options',
  config: { languageOptions: { parserOptions: { lang: 'ts' } } },
  rule: defineTypedRule({
    create({ sourceCode, report }) {
      const seen = new WeakSet<ESTree.ObjectExpression>()

      function check(
        node: ESTree.ExportDefaultDeclaration | ESTree.CallExpression,
      ) {
        const options = getVueComponentOptions(sourceCode, node)

        if (options && !seen.has(options)) {
          seen.add(options)
          report({ node: options, message: sourceCode.getText(options) })
        }
      }

      return {
        ExportDefaultDeclaration: check,
        CallExpression: check,
      }
    },
  }),
  valid: [
    'export default options',
    'export default defineComponent({})',
    "import {defineComponent} from 'vue'; defineComponent(() => {})",
    'defineOptions(opts, {}); const options = defineOptions({})',
    "import {defineComponent} from 'vue'; defineComponent(setup, options); defineComponent(...args, {})",
  ],
  invalid: [
    {
      code: "import {defineComponent} from 'vue'; export default (defineComponent({ name: 'Foo' }) as Component) satisfies Component",
      errors: [{ message: "{ name: 'Foo' }" }],
    },
    {
      code: "import {defineComponent} from 'vue'; export default defineComponent(props => () => null, { props: ['x'] })",
      errors: [{ message: "{ props: ['x'] }" }],
    },
    {
      code: "import * as Vue from 'vue'; Vue.defineComponent(function () {}, { emits: [] }); Vue.defineComponent(setup as Setup, { name } as const)",
      errors: [{ message: '{ emits: [] }' }, { message: '{ name }' }],
    },
    {
      code: "import { defineComponent } from 'vue'; defineComponent(helpers.setup, { name } satisfies Options)",
      errors: [{ message: '{ name }' }],
    },
    {
      code: 'export default { props: [] } satisfies Options',
      errors: [{ message: '{ props: [] }' }],
    },
    {
      code: "import {defineComponent as component} from 'vue'; export default component({ setup } as const)",
      errors: [{ message: '{ setup }' }],
    },
    {
      code: "import * as Vue from 'vue'; Vue.defineComponent({}); defineOptions({ inheritAttrs: false })",
      errors: [{ message: '{}' }, { message: '{ inheritAttrs: false }' }],
    },
  ],
})
