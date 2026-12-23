# Vue scripts

Import the script helpers from `oxlint-plugin-kit/vue`. They use Oxlint's AST and scopes and require no Vue compiler dependency.

## Example rule

This rule reports calls to Vue's `ref` in single-file components, including calls through an import alias. It also reports a `defineModel` declaration that uses the default model name.

```ts
import { defineTypedRule } from 'oxlint-plugin-kit'
import { getDefineModel, isVueApiCall, isVueFile } from 'oxlint-plugin-kit/vue'

export const checkScript = defineTypedRule({
  meta: {
    messages: {
      ref: 'Review this ref.',
      model: 'Use a named model.',
    },
  },
  createOnce(context) {
    return {
      before() {
        return isVueFile(context.filename)
      },
      CallExpression(node) {
        if (isVueApiCall(context.sourceCode, node, 'ref')) {
          context.report({ node, messageId: 'ref' })
        }
        if (getDefineModel(context.sourceCode, node)?.name === 'modelValue') {
          context.report({ node, messageId: 'model' })
        }
      },
    }
  },
})
```

## File and scope

`isVueFile(filename)` checks for a literal `.vue` suffix. The other helpers also work on JavaScript and TypeScript snippets and leave filename filtering to the rule.

The Vue helpers use the same minimum Oxlint version as the main entry point (1.94.0).

Oxlint exposes each inline `<script>` and `<script setup>` block as a separate program. Each visitor sees only the current script's text, imports and bindings. The AST does not identify the setup attribute or expose the template or styles. A template-only component has no script program to visit.

## Calls

Pass `context.sourceCode` and a `CallExpression` to each helper. Getters return `undefined` for unmatched calls.

- `getVueApiCall(sourceCode, node)` returns the named export from `vue`. For example, both `r()` after `import { ref as r } from 'vue'` and `Vue.ref()` after `import * as Vue from 'vue'` return `'ref'`. It uses [import path analysis](./scope.md) to follow static members and const aliases. It excludes default imports, nested paths like `Vue.ref.call`, type-only imports and shadowed bindings. It does not check the export against a list of Vue APIs.
- `isVueApiCall(sourceCode, node, name?)` tests for any such call or one specific export.
- `getVueCompilerMacro(sourceCode, node)` returns a `VueCompilerMacro` name for an unshadowed identifier call in a top-level expression statement or variable initializer. Supported names are `defineProps`, `defineEmits`, `defineModel`, `defineOptions`, `defineExpose`, `defineSlots` and `withDefaults`. `defineOptions` and `defineExpose` require a standalone expression statement. Optional calls and member calls are excluded. A matching call in an ordinary script can also match.
- `isVueCompilerMacro(sourceCode, node, name?)` tests for any such macro or one specific name.

Macro syntax takes precedence over API detection. For example, after `import { defineProps } from 'vue'`, a top-level `defineProps()` matches only the macro helper. Type-only imports also leave macros visible. Local value declarations and other value imports shadow the macro. A renamed Vue import such as `import { defineProps as props } from 'vue'` makes `props()` an API call.

`withDefaults` requires a direct `defineProps` call and a second argument without a spread. Wrapping the inner call in a TypeScript assertion prevents both matches. The helpers check call structure and bindings, leaving validation of prop types and default values to Vue.

## Declarations

Use these getters in a `CallExpression` visitor. Expression fields contain AST nodes with parentheses and TypeScript wrappers removed. Type fields contain the original TypeScript nodes. Missing arguments and spread arguments yield `undefined` for the corresponding fields.

| Helper                             | Fields                                             | Example                                                                                                                       |
| ---------------------------------- | -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `getDefineProps(sourceCode, node)` | `runtime`, `typeArgument`, `defaults`              | In `withDefaults(defineProps<Props>(), { x: 1 })`, visit the inner call to read `Props` and the defaults object exactly once. |
| `getDefineEmits(sourceCode, node)` | `runtime`, `typeArgument`                          | `defineEmits(['save'])` returns the array node in `runtime`.                                                                  |
| `getDefineModel(sourceCode, node)` | `name`, `options`, `typeArgument`, `modifiersType` | `defineModel<string, Mods>('title', opts)` gives the string `title` and the nodes for `opts`, `string` and `Mods`.            |

Destructuring defaults in `const { x = 1 } = defineProps<Props>()` belong to the binding pattern. Only `withDefaults` supplies the `defaults` field.

A string literal or template literal without substitutions selects a model name. Otherwise the name defaults to `modelValue` and the first argument supplies options. A leading spread makes the model position ambiguous, so the entire getter returns `undefined`.

## Component options

`getVueComponentOptions(sourceCode, node)` returns an inline `ObjectExpression` from a default object export, a Vue `defineComponent` call or a `defineOptions` macro. It accepts an `ExportDefaultDeclaration` (including a wrapped `defineComponent` call) or a `CallExpression`. For `defineComponent(setup, options)`, the second argument can supply inline options when the first is a function expression, arrow function, identifier or member expression. The helper does not resolve options stored in variables.

When visiting both exports and calls, track the options object by identity. This also handles calls wrapped in `as` or `satisfies` expressions.

```ts
import { defineTypedRule } from 'oxlint-plugin-kit'
import type { NodeOfType } from 'oxlint-plugin-kit'
import { getVueComponentOptions, isVueFile } from 'oxlint-plugin-kit/vue'

export const checkOptions = defineTypedRule({
  meta: { messages: { options: 'Review component options.' } },
  create(context) {
    const seen = new WeakSet<NodeOfType<'ObjectExpression'>>()

    function check(
      node: NodeOfType<'ExportDefaultDeclaration' | 'CallExpression'>,
    ) {
      const options = getVueComponentOptions(context.sourceCode, node)

      if (isVueFile(context.filename) && options && !seen.has(options)) {
        seen.add(options)
        context.report({ node: options, messageId: 'options' })
      }
    }

    return { ExportDefaultDeclaration: check, CallExpression: check }
  },
})
```

Iterate over `options.properties` and use [getStaticPropertyName](./ast.md) to read option keys.
