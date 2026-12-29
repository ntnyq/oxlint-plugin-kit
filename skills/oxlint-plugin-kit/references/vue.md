# Vue script rules

Import Vue helpers from `oxlint-plugin-kit/vue`. For an SFC-only rule, filter with `isVueFile(context.filename)`. Oxlint visits each inline script separately. The script AST has no setup attribute or template nodes. Use the host's template parser for template rules.

## Choose a rule example

Save each TypeScript block in its own `*.test.mts` file and run `node --test <file>` with a Node version that supports type stripping. The cases use script snippets to isolate binding and declaration behavior.

- [API references and calls](./vue-api.md) matches original exports, filters built-in APIs and converts event names.
- [Reactivity](./vue-reactivity.md) traces ref values passed to `watch` through aliases and source arrays.
- [Compiler macros](./vue-macros.md) finds prop defaults in runtime options, `withDefaults` and destructuring.
- [Component declarations](./vue-components.md) checks local registrations against the explicit component name and avoids duplicate reports.
- [TypeScript resolution](./vue-types.md) checks slot optionality across local and imported declarations.

Use `getVueApi` or `isVueApi` for expressions and `getVueApiCall` or `isVueApiCall` for calls. Filter by the original export name to handle import aliases and namespace calls.

Reuse `BUILT_IN_VUE_REF_APIS` and `BUILT_IN_VUE_LIFECYCLE_HOOKS` in custom API filters. `BUILT_IN_VUE_MACROS` lists supported macro names. Use `getVueCompilerMacro` to check macro calls in scope.

## Flag a required prop

Pass `context` as the third argument to `getVueProps`, `getVueEmits`, or `getVueSlots` to resolve relative TypeScript imports from `context.filename`. Omit it for local types only. When a prop key belongs to another file, report the local macro call. Check `prop.required` for effective optionality after mapped types and skip unresolved runtime flags.

```ts
import { defineTypedRule } from 'oxlint-plugin-kit'
import { run } from 'oxlint-plugin-kit/node-tester'
import { getDefineProps, getVueProps } from 'oxlint-plugin-kit/vue'

const rule = defineTypedRule({
  meta: {
    messages: {
      title: 'Make title optional.',
    },
  },
  createOnce(context) {
    return {
      CallExpression(node) {
        const { sourceCode } = context
        if (!getDefineProps(sourceCode, node)) return
        for (const prop of getVueProps(sourceCode, node, context) ?? []) {
          if (prop.name === 'title' && prop.required) {
            const location =
              prop.kind === 'type' && prop.filename ? node : prop.key
            context.report({ node: location, messageId: 'title' })
          }
        }
      },
    }
  },
})

run({
  name: 'optional-title',
  rule,
  valid: [
    { filename: 'a.ts', code: 'defineProps<{ title?: string }>()' },
    'defineProps({ title: { required: dynamic } })',
    'function f(defineProps) { defineProps({ title: { required: true } }) }',
  ],
  invalid: [
    {
      code: 'defineProps({ title: { required: true } })',
      errors: [
        {
          messageId: 'title',
          line: 1,
          column: 14,
        },
      ],
    },
    {
      filename: 'b.ts',
      code: 'type Props = { title?: string }; defineProps<Required<Props>>()',
      errors: [
        {
          messageId: 'title',
        },
      ],
    },
  ],
})
```
