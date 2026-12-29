# Vue compiler macros

## Find a default by its public prop name

This rule lets the parent component decide what to display when `title` is missing. Visit the inner `defineProps` once. A default in `withDefaults` belongs to the wrapper, a runtime default belongs to the prop options, and a destructuring default belongs to the binding pattern. Report the expression that supplies the fallback.

```ts
import { defineTypedRule } from 'oxlint-plugin-kit'
import { run } from 'oxlint-plugin-kit/node-tester'
import {
  getDefineProps,
  getVuePropDefaults,
  getVuePropsDestructure,
} from 'oxlint-plugin-kit/vue'

const rule = defineTypedRule({
  meta: {
    messages: { fallback: 'Let the parent supply the title fallback.' },
  },
  create({ sourceCode, report }) {
    return {
      CallExpression(node) {
        if (!getDefineProps(sourceCode, node)) return

        const fallback = getVuePropDefaults(sourceCode, node)?.get('title')
        if (fallback) report({ node: fallback, messageId: 'fallback' })

        const pattern = getVuePropsDestructure(sourceCode, node)
        for (const binding of pattern?.bindings ?? []) {
          if (binding.name === 'title' && binding.defaultValue) {
            report({ node: binding.defaultValue, messageId: 'fallback' })
          }
        }
      },
    }
  },
})

run({
  name: 'no-title-default',
  rule,
  valid: [
    "const { label: title = 'A' } = defineProps(['label'])",
    "import { defineProps } from './local'; defineProps({ title: { default: 'A' } })",
    "withDefaults(defineProps(), { title: 'A', ...unknown })",
  ],
  invalid: [
    {
      code: "const { title: label = 'A' } = defineProps(['title'])",
      errors: [{ messageId: 'fallback', line: 1, column: 23 }],
    },
    {
      filename: 'panel.ts',
      code: "withDefaults(defineProps<{ title?: string }>(), { title: 'A' })",
      errors: [{ messageId: 'fallback', line: 1, column: 57 }],
    },
    {
      code: "defineProps({ title: { default: 'A' } })",
      errors: [{ messageId: 'fallback', line: 1, column: 32 }],
    },
  ],
})
```

In the first invalid case, `binding.name` is `'title'` and `binding.local.name` is `'label'`. Nested patterns stay in `pattern.pattern`. The defaults map preserves factory expressions and omits keys that a later unknown spread could overwrite.

## Select a macro by placement and binding

Use `getVueCompilerMacro(sourceCode, node)` to dispatch by name. A top-level call to an unshadowed macro can match in an ordinary script too. A same-name Vue import keeps macro precedence. A renamed Vue import such as `import { defineProps as props } from 'vue'` makes `props()` an API call. Local value bindings shadow the macro.

| Input                                                    | What to inspect                                                                                                                                                                                          |
| -------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `const model = defineModel<string, Mods>('title', opts)` | `getDefineModel(sourceCode, node)` returns `name` equal to `'title'`, plus `options`, `typeArgument` and `modifiersType`. An options-only call uses `'modelValue'`. A leading spread yields `undefined`. |
| `const emit = defineEmits(['save'])`                     | Read `getDefineEmits(sourceCode, node)?.runtime` for the array or use `getVueEmits` for individual events.                                                                                               |
| `defineSlots<Slots>()`                                   | Read `getDefineSlots(sourceCode, node)?.typeArgument` for the reference or use `getVueSlots` for [resolved members](./vue-types.md).                                                                     |
| `defineExpose({ focus })`                                | Read `getDefineExpose(sourceCode, node)?.runtime` on a standalone call.                                                                                                                                  |
| `defineOptions({ name: 'Panel' })`                       | Pass the standalone call to [getVueComponentOptions](./vue-components.md).                                                                                                                               |

## Check the public interface of a component

This project checks both Vue files and extracted scripts ending in `.setup.ts`. Pass script text to RuleTester. Use the TypeScript suffix for cases that contain type arguments.

The policy requires named models, typed events and slots, and an explicit object for exposed members. It reserves the event name `internal`. Use the macro name to dispatch, then inspect the original arguments or resolved fields. The built-in list can also validate a rule's configuration before visiting any files.

```ts
import { defineTypedRule } from 'oxlint-plugin-kit'
import { run } from 'oxlint-plugin-kit/node-tester'
import {
  BUILT_IN_VUE_MACROS,
  getDefineEmits,
  getDefineExpose,
  getDefineModel,
  getDefineSlots,
  getVueCompilerMacro,
  getVueEmits,
  isVueFile,
} from 'oxlint-plugin-kit/vue'
import type { VueCompilerMacro } from 'oxlint-plugin-kit/vue'

const supported = new Set<string>(BUILT_IN_VUE_MACROS)
function selectMacros(names: string[]) {
  return new Set(
    names.filter((name): name is VueCompilerMacro => supported.has(name)),
  )
}
const enabled = selectMacros([
  'defineModel',
  'defineEmits',
  'defineSlots',
  'defineExpose',
])

const rule = defineTypedRule({
  meta: {
    messages: {
      model: 'Use a named model.',
      typed: 'Supply a type argument.',
      expose: 'Pass an inline object to defineExpose.',
      event: 'Keep internal events private.',
    },
  },
  create(context) {
    if (!isVueFile(context.filename) && !context.filename.endsWith('.setup.ts'))
      return {}
    const { sourceCode, report } = context
    return {
      CallExpression(node) {
        const macro = getVueCompilerMacro(sourceCode, node)
        if (!macro || !enabled.has(macro)) return
        switch (macro) {
          case 'defineModel':
            if (getDefineModel(sourceCode, node)?.name === 'modelValue') {
              report({ node, messageId: 'model' })
            }
            break
          case 'defineExpose':
            if (
              getDefineExpose(sourceCode, node)?.runtime?.type
              !== 'ObjectExpression'
            ) {
              report({ node, messageId: 'expose' })
            }
            break
          case 'defineSlots':
            if (!getDefineSlots(sourceCode, node)?.typeArgument)
              report({ node, messageId: 'typed' })
            break
          case 'defineEmits':
            if (!getDefineEmits(sourceCode, node)?.typeArgument) {
              report({ node, messageId: 'typed' })
              return
            }
            for (const event of getVueEmits(sourceCode, node, context) ?? []) {
              if (event.name === 'internal') {
                report({
                  node:
                    event.kind === 'type' && event.filename ? node : event.key,
                  messageId: 'event',
                })
              }
            }
        }
      },
    }
  },
})

function sfc(script: string) {
  return { filename: 'Panel.vue', code: script }
}

run({
  name: 'explicit-component-api',
  rule,
  valid: [
    'defineModel()',
    sfc("defineModel('title'); defineExpose({ focus })"),
    {
      filename: 'Panel.setup.ts',
      code: 'defineSlots<{ header(): void }>(); defineEmits<{ save: [] }>()',
    },
    sfc('function defineModel() {} defineModel()'),
  ],
  invalid: [
    { ...sfc('defineModel()'), errors: [{ messageId: 'model' }] },
    { ...sfc('defineSlots()'), errors: [{ messageId: 'typed' }] },
    { ...sfc("defineEmits(['save'])"), errors: [{ messageId: 'typed' }] },
    {
      filename: 'Panel.setup.ts',
      code: 'defineEmits<{ internal: [] }>()',
      errors: [{ messageId: 'event' }],
    },
    { ...sfc('defineExpose(api)'), errors: [{ messageId: 'expose' }] },
  ],
})
```
