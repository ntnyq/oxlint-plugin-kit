import type { ESTree } from '@oxlint/plugins'
import { expectTypeOf } from 'vitest'
import { defineTypedRule } from '../../src'
import { run } from '../../src/tester/vitest'
import {
  getVueComponentName,
  getVuePropsDestructure,
  getVueRegisteredComponents,
  getVueRegisteredDirectives,
  getVueSetupFunction,
  getVueSlots,
} from '../../src/vue'

run({
  name: 'Vue slot declarations and destructured props',
  rule: defineTypedRule({
    createOnce(context) {
      return {
        CallExpression(node) {
          const { sourceCode } = context
          const slots = getVueSlots(sourceCode, node)
          const props = getVuePropsDestructure(sourceCode, node)

          if (slots) {
            const names = slots.map(
              slot => slot.name + (slot.node.optional ? '?' : ''),
            )

            context.report({ node, message: 'slots ' + JSON.stringify(names) })
          }

          if (props) {
            const bindings = props.bindings.map(
              ({ name, local, defaultValue }) => [
                name,
                local.name,
                defaultValue && sourceCode.getText(defaultValue),
              ],
            )

            context.report({
              node: props.pattern,
              message: JSON.stringify([
                bindings,
                props.rest && sourceCode.getText(props.rest),
              ]),
            })
          }
        },
      }
    },
  }),
  valid: [
    'const props = defineProps(); const { x } = props',
    'function f(){ const { x } = defineProps(); defineSlots() }',
    'const defineProps = f; const { x } = defineProps()',
    'const defineSlots = f; defineSlots()',
    {
      filename: 'a.ts',
      code: "import type { S } from './slots'; defineSlots<S>()",
    },
    'defineSlots(); const [x] = defineProps()',
  ],
  invalid: [
    {
      filename: 'a.ts',
      code: `interface Base { default(): any }
        interface More extends Base { title?: () => any }
        type Slots = More & { 'item-end'(): any; (event: 'skip'): void }
        const slots = defineSlots<Slots>()`,
      errors: [{ message: 'slots ["default","title?","item-end"]' }],
    },
    {
      filename: 'a.ts',
      code: 'defineSlots<{}>()',
      errors: [{ message: 'slots []' }],
    },
    {
      code: "const key = 'count'; const { title, [key]: n = make(1), ...others } = defineProps()",
      errors: [
        {
          message:
            '[[["title","title",null],["count","n","make(1)"]],"...others"]',
        },
      ],
    },
    {
      filename: 'a.ts',
      code: 'const { x: y = 1 } = withDefaults(defineProps<Props>(), { x: 2 }) as Props',
      errors: [{ message: '[[["x","y","1"]],null]' }],
    },
    {
      code: 'const { [key]: x, nested: { y } } = defineProps()',
      errors: [{ message: '[[[null,"x",null]],null]' }],
    },
  ],
})

run({
  name: 'Vue component names, registrations and setup functions',
  rule: defineTypedRule({
    create({ sourceCode, report }) {
      function check(
        node: ESTree.ExportDefaultDeclaration | ESTree.CallExpression,
      ) {
        const name = getVueComponentName(sourceCode, node)
        const components = getVueRegisteredComponents(sourceCode, node)
        const directives = getVueRegisteredDirectives(sourceCode, node)
        const setup = getVueSetupFunction(sourceCode, node)

        expectTypeOf(name).toEqualTypeOf<string | undefined>()
        expectTypeOf(setup).toEqualTypeOf<
          ESTree.ArrowFunctionExpression | ESTree.Function | undefined
        >()

        if (name !== undefined || components || directives || setup) {
          const entries = (fields: typeof components) =>
            fields
            && Array.from(
              fields,
              ([key, field]) => key + '=' + sourceCode.getText(field.value),
            ).join(',')

          report({
            node,
            message: [
              name,
              entries(components),
              entries(directives),
              setup?.type,
            ].join('|'),
          })
        }
      }

      return {
        ExportDefaultDeclaration: check,
        CallExpression(node) {
          if (node.parent.type === 'ExpressionStatement') {
            check(node)
          }
        },
      }
    },
  }),
  valid: [
    "import { defineComponent } from 'other'; defineComponent(() => {})",
    "const defineOptions = f; defineOptions({name: 'X'})",
    'export default { name: getName(), components: list, directives: [], setup: external }',
    "export default { name: 'X', components: {}, setup() {}, ...unknown }",
    'function setup() {} setup = other; export default { setup }',
    "import {defineComponent} from 'vue'; defineComponent(...args)",
  ],
  invalid: [
    {
      code: "const prefix = 'My'; const components = { Card, 'a-b': Button }; export default { name: prefix + 'Card', components, directives: { focus: vFocus }, setup() {} }",
      errors: [
        {
          message:
            'MyCard|Card=Card,a-b=Button|focus=vFocus|FunctionExpression',
        },
      ],
    },
    {
      code: "const k = 'show'; defineOptions({ name: 'Panel', components: { A, ...unknown, B }, directives: { [k]: first, show: last } })",
      errors: [{ message: 'Panel|B=B|show=last|' }],
    },
    {
      filename: 'a.ts',
      code: "import {defineComponent as dc} from 'vue'; const init = () => ({}); export default dc(init as Setup, {name:'Foo'}) satisfies Component",
      errors: [{ message: 'Foo|||ArrowFunctionExpression' }],
    },
    {
      code: "import * as V from 'vue'; V.defineComponent(function () {})",
      errors: [{ message: '|||FunctionExpression' }],
    },
    {
      code: "import {defineComponent} from 'vue'; defineComponent({ setup }); function setup() {}",
      errors: [{ message: '|||FunctionDeclaration' }],
    },
    {
      code: 'const init = async () => ({}); export default { setup: init, components: {} }',
      errors: [{ message: '|||ArrowFunctionExpression' }],
    },
  ],
})
