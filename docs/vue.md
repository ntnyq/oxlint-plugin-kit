# Vue scripts

Import the script helpers from `oxlint-plugin-kit/vue`. They use Oxlint's AST and scopes and require no Vue compiler dependency.

## Example rule

This rule reports calls that create individual Vue refs in single-file components, including calls through an import alias. It also reports a `defineModel` declaration that uses the default model name.

```ts
import { defineTypedRule } from 'oxlint-plugin-kit'
import { getDefineModel, isVueFile, isVueRefCall } from 'oxlint-plugin-kit/vue'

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
        if (isVueRefCall(context.sourceCode, node)) {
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

## Names and listeners

These string helpers follow Vue's runtime naming rules. They preserve underscores and distinguish consecutive capitals.

| Helper                       | Example                                   | Result                                  |
| ---------------------------- | ----------------------------------------- | --------------------------------------- |
| `camelize`                   | `camelize('Foo_bar-baz')`                 | `'Foo_barBaz'`                          |
| `hyphenate`                  | `hyphenate('XMLHttpRequest')`             | `'x-m-l-http-request'`                  |
| `capitalize`                 | `capitalize('fooBAR')`                    | `'FooBAR'`                              |
| `toHandlerKey`               | `toHandlerKey('update:modelValue')`       | `'onUpdate:modelValue'`                 |
| `isOn`                       | `isOn('onClick')`                         | `true`                                  |
| `isModelListener`            | `isModelListener('onUpdate:title')`       | `true`                                  |
| `getComponentNameCandidates` | `getComponentNameCandidates('my-button')` | `['my-button', 'myButton', 'MyButton']` |

`toHandlerKey('')` returns `''`. `isOn` requires `on` followed by a character outside ASCII `a`–`z`, so `on:click` matches and `onclick` does not. `isModelListener` checks the exact prefix `onUpdate:`. Component candidates keep the first occurrence of each spelling in lookup order.

## API references and computed values

Use `getVueApi(sourceCode, expression)` to read the original export name and `isVueApi(sourceCode, expression, name?)` to test it. After `import { ref as r } from 'vue'; const make = r`, both `r` and `make` resolve to `'ref'`. Namespace members such as `Vue.ref` also work. Pass the callee to inspect an import reference. Pass the whole call to `getVueApiCall` to apply macro precedence.

Both predicates accept a single name, a readonly array, or several names as separate arguments. Matching is exact and case-sensitive. Omitting the filter matches any resolved named export. An empty array matches none.

```ts
// For r(0) after import { ref as r } from 'vue'
isVueApi(sourceCode, node.callee, ['shallowRef', 'ref']) // true
isVueApiCall(sourceCode, node, 'shallowRef', 'ref') // true
```

`getVueComputedGetter(sourceCode, call)` and `getVueComputedSetter(sourceCode, call)` return function expression or arrow function nodes from Vue's `computed`. Both follow const aliases and unwrap TypeScript assertions. Missing or unresolved functions yield `undefined`.

```ts
import { computed as derive } from 'vue'

const count = derive(() => items.length) // getter only
const label = derive({
  get() {
    return title.value
  },
  set: value => {
    title.value = value
  },
})
```

For the second call, the getter is a `FunctionExpression` and the setter is an `ArrowFunctionExpression`.

## Built-in Vue names

The `oxlint-plugin-kit/vue` entry point exports three readonly tuples of names:

- `BUILT_IN_VUE_MACROS` defines the `VueCompilerMacro` union recognized by `getVueCompilerMacro`.
- `BUILT_IN_VUE_REF_APIS` lists the individual ref factories recognized by `isVueRefCall`. It excludes `computed` and `toRefs`.
- `BUILT_IN_VUE_LIFECYCLE_HOOKS` lists the Composition API hooks recognized by `isVueLifecycleHookCall`.

For a custom filter, pass a tuple of API names to `isVueApiCall` or extend it with a spread, as in `isVueApiCall(sourceCode, node, [...BUILT_IN_VUE_REF_APIS, 'computed'])`. Use `getVueCompilerMacro` for macro calls so local bindings are respected.

## Reactivity and lifecycle hooks

Pass `sourceCode` and a `CallExpression` to these predicates. They use `isVueApiCall` to resolve the original export, so a local function named `ref` or `watch` will not match.

| Predicate                | Vue exports                                                                                                                                                                                                  |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `isVueRefCall`           | `ref`, `shallowRef`, `customRef`, `toRef`, `useTemplateRef`                                                                                                                                                  |
| `isVueReactiveCall`      | `reactive`, `shallowReactive`                                                                                                                                                                                |
| `isVueComputedCall`      | `computed`                                                                                                                                                                                                   |
| `isVueWatchCall`         | `watch`, `watchEffect`, `watchPostEffect`, `watchSyncEffect`                                                                                                                                                 |
| `isVueLifecycleHookCall` | `onBeforeMount`, `onMounted`, `onBeforeUpdate`, `onUpdated`, `onBeforeUnmount`, `onUnmounted`, `onActivated`, `onDeactivated`, `onErrorCaptured`, `onRenderTracked`, `onRenderTriggered`, `onServerPrefetch` |

### Ref expressions

`getVueRefSource(sourceCode, expression)` returns the original call node for an individual ref or computed ref. It follows earlier plain `const` aliases through repeated reads, closures and TypeScript assertions. It returns `undefined` for unknown sources, including mutable bindings, destructured variables and calls to `toRefs`. `isVueRef(sourceCode, expression)` tests whether this lookup succeeds.

```ts
import { computed, ref, watch } from 'vue'

const count = ref(0)
const alias = count
const doubled = computed(() => alias.value * 2)
watch([alias, doubled], render)
```

For the two identifiers in the array, `getVueRefSource` returns the `ref(0)` and `computed(...)` calls respectively. `isVueRefValue(sourceCode, expression)` matches `alias.value`, `alias?.value` and `alias['value']`. Computed keys must resolve statically to `'value'`.

### Watch sources

`getVueWatchSources(sourceCode, call)` returns the original source expressions in order. The example above yields the two identifier nodes for `alias` and `doubled`. A single source such as `watch(() => count.value, render)` yields an array containing the arrow function.

The helper expands array literals and array aliases that [resolveExpression](./scope.md) can safely follow. Other expressions remain a single source. An empty array yields `[]`. Missing or spread arguments in the source position, array holes, spread elements and calls other than Vue's `watch` yield `undefined`. Effect variants track dependencies implicitly.

## Calls

Pass `context.sourceCode` and a `CallExpression` to each helper. Getters return `undefined` for unmatched calls.

- `getVueApiCall(sourceCode, node)` returns the named export from `vue`. For example, both `r()` after `import { ref as r } from 'vue'` and `Vue.ref()` after `import * as Vue from 'vue'` return `'ref'`. It uses [import path analysis](./scope.md) to follow static members and const aliases. It excludes default imports, nested paths like `Vue.ref.call`, type-only imports and shadowed bindings. It does not check the export against a list of Vue APIs.
- `isVueApiCall(sourceCode, node, name?)` matches calls by original export name using the same filters as `isVueApi`.
- `getVueCompilerMacro(sourceCode, node)` returns a `VueCompilerMacro` name for an unshadowed identifier call in a top-level expression statement or variable initializer. Supported names are `defineProps`, `defineEmits`, `defineModel`, `defineOptions`, `defineExpose`, `defineSlots` and `withDefaults`. `defineOptions` and `defineExpose` require a standalone expression statement. Optional calls and member calls are excluded. A matching call in an ordinary script can also match.
- `isVueCompilerMacro(sourceCode, node, name?)` tests for any such macro or one specific name.

Macro syntax takes precedence over API detection. For example, after `import { defineProps } from 'vue'`, a top-level `defineProps()` matches only the macro helper. Type-only imports also leave macros visible. Local value declarations and other value imports shadow the macro. A renamed Vue import such as `import { defineProps as props } from 'vue'` makes `props()` an API call.

`withDefaults` requires a direct `defineProps` call and a second argument without a spread. Wrapping the inner call in a TypeScript assertion prevents both matches. The helpers check call structure and bindings, leaving validation of prop types and default values to Vue.

## Declarations

Use these getters in a `CallExpression` visitor. Expression fields contain AST nodes with parentheses and TypeScript wrappers removed. Type fields contain the original TypeScript nodes. Missing arguments and spread arguments yield `undefined` for the corresponding fields.

| Helper                              | Fields                                             | Example                                                                                                                       |
| ----------------------------------- | -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `getDefineProps(sourceCode, node)`  | `runtime`, `typeArgument`, `defaults`              | In `withDefaults(defineProps<Props>(), { x: 1 })`, visit the inner call to read `Props` and the defaults object exactly once. |
| `getDefineEmits(sourceCode, node)`  | `runtime`, `typeArgument`                          | `defineEmits(['save'])` returns the array node in `runtime`.                                                                  |
| `getDefineModel(sourceCode, node)`  | `name`, `options`, `typeArgument`, `modifiersType` | `defineModel<string, Mods>('title', opts)` gives the string `title` and the nodes for `opts`, `string` and `Mods`.            |
| `getDefineSlots(sourceCode, node)`  | `typeArgument`                                     | `defineSlots<Slots>()` returns the type reference for `Slots`.                                                                |
| `getDefineExpose(sourceCode, node)` | `runtime`, `typeArgument`                          | `defineExpose<Api>({ focus })` returns the object and its explicit type.                                                      |

Destructuring defaults in `const { x = 1 } = defineProps<Props>()` belong to the binding pattern. Only `withDefaults` supplies the `defaults` field.

A string literal or template literal without substitutions selects a model name. Otherwise the name defaults to `modelValue` and the first argument supplies options. A leading spread makes the model position ambiguous, so the entire getter returns `undefined`.

## Props, defaults and emits

Pass a macro call, a component call or a default export to `getVueProps(sourceCode, node)` and `getVueEmits(sourceCode, node)`. These helpers also read `props` and `emits` from the [component options](#component-options) below. Visit the inner `defineProps` call for `withDefaults`.

Runtime entries follow source order. An empty declaration yields `[]`. Unmatched calls and wholly unresolved declarations yield `undefined`. Each entry has a `name` (possibly `undefined` for dynamic keys), a `node` for the declaration and a `key` for reporting.

| `kind`   | Input                                                                        | `node` and `key`                                                                                                                  |
| -------- | ---------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `array`  | `defineProps(['title'])`                                                     | Both point to the array element. Holes and spreads are skipped.                                                                   |
| `object` | `defineEmits({ save: null })`                                                | The property and its key. Explicit properties are retained even when a spread follows.                                            |
| `type`   | `defineProps<{ title?: string }>()`, `defineEmits<{ save: [id: number] }>()` | The property or method signature and its key.                                                                                     |
| `type`   | `defineEmits<(e: 'open' \| 'close') => void>()`                              | One entry per string literal in the first parameter, with the function type or call signature as `node` and the literal as `key`. |

Props also expose `required`. Array props are optional. TypeScript declarations use the effective optionality after resolving the type. Runtime options use the static boolean `required` flag, defaulting to `false` when absent. An unresolved flag or options reference yields `undefined`.

`getVuePropDefaults(sourceCode, node)` returns a map from prop names to the original expressions in `withDefaults` or runtime `default` fields. It preserves factory functions. Only keys that survive later spreads and computed writes are included. The result is `undefined` when there is no analyzable defaults or runtime props object.

### Local TypeScript declarations

`getVueProps`, `getVueEmits` and `getVueSlots` follow local interfaces, type aliases, intersections and interface inheritance in the current script block. They use Oxlint's scope bindings, so declarations can appear after the macro. Exported types declared in the same block also work.

```ts
interface Base {
  id: string
  title?: string
}
type Flags = { active?: boolean }
interface Props extends Base, Flags {
  title: string
}
type CardProps = Props & { count: number }
defineProps<CardProps>() // id, title, active?, count

type Action = 'save' | 'cancel'
interface Actions {
  (event: Action): void
}
interface Events extends Actions {
  (event: 'open', id: string): void
}
defineEmits<Events>() // save, cancel, open
```

- Intersections and base lists are read left to right, with bases before the interface body. Merged interface declarations contribute their members. Recursive references stop at the active declaration. A shared base can be instantiated with different type arguments.
- A named member keeps its first position. Later declarations supply the reporting node, except that a required prop takes precedence over an optional one. In the example, `title` points to the required property in `Props`.
- Emit call signatures retain separate entries for overloads. A local alias for the event parameter can supply a string literal or a union of string literals. The entry's `node` points to the signature and `key` to the literal, even when the literal appears in another declaration.

### Generics and utility types

Type arguments bind to the parameters of each local alias or interface, including in `extends` clauses. Defaults can refer to earlier parameters. Different uses of the same declaration keep separate bindings.

```ts
interface Form {
  id: string
  title?: string
  draft: boolean
}
type Editable<T, K extends keyof T = keyof T> = Partial<Pick<T, K>>
type Props = Editable<Form, 'title' | 'draft'> & Required<Pick<Form, 'id'>>
defineProps<Props>() // title?, draft?, id

type Layout<T = { header(): unknown }> = { slots: T }
defineSlots<Partial<Layout['slots']>>() // header?

type EventName<T = 'cancel'> = T
interface Action<T> {
  (event: T): void
}
defineEmits<Action<'save' | EventName>>() // save, cancel
```

- `Partial<T>` makes named members optional. `Required<T>` removes the optional marker from each available member.
- `Pick<T, K>` keeps the selected names. `Omit<T, K>` removes them. Both preserve declaration order and accept literal keys, local aliases, unions of keys and finite `keyof` results. An unresolved key set yields `undefined`. An empty selection yields `[]`.
- The utilities apply to named properties and methods. They drop call signatures. A local or imported type with the same name takes precedence over a built-in utility.
- Read `field.optional` for the effective optionality of a typed property or method. For props, `required` is its inverse. The original `node` and `key` remain available for reporting. In the example, the slot has `optional === true` while `node.optional === false`.

### Unions and indexed access

```ts
type Card = { id: string; title: string } | { id: string; count?: number }
defineProps<Card>() // id, title?, count?

type Config = {
  small: { size: number }
  large: { size: number; wide: boolean }
}
defineProps<Config['small' | 'large']>() // size, wide?

type Actions = { names: ['open', 'close'] }
defineEmits<(event: Actions['names'][number]) => void>() // open, close
```

A union lists named members in first-seen order. A prop is required only when every branch requires it. A member missing from a branch stays optional under `Required`. For an intersection, one required declaration suffices. `keyof` on a union includes only common names, including optional ones. `Pick` and `Omit` also work on those common names.

Indexed access follows property annotations, including through generic arguments and chained lookups. A union of indexes combines the selected values as a union. Arrays and tuples accept numeric literals and `number`.

Known members in other branches are retained. For example, `External & { local: string }` yields a required `local`, while `External | { local: string }` yields an optional one. Type parameter constraints do not supply missing arguments.

### Imported types

Pass the rule context as the third argument to `getVueProps`, `getVueEmits`, or `getVueSlots` to resolve relative imports. The two-argument form only reads the current script.

```ts
// form.ts
export interface Form {
  title?: string
  count: number
}
```

```ts
// Component.vue, inside <script setup lang="ts">
import type { Form as Fields } from './form'

defineProps<Required<Fields>>()
defineSlots<
  import('./form').Form extends { count: number } ? { header(): void } : {}
>()
```

The third argument accepts `VueTypeOptions`. Its `filename` identifies the importing script. The default resolver checks relative TypeScript files and directory indexes, including `.ts`, `.tsx`, `.d.ts`, `.mts` and `.cts`. It maps explicit `.js`, `.mjs` and `.cjs` paths to TypeScript equivalents. A custom `resolveModule(specifier, importer)` replaces that lookup for all imports, including transitive ones. Return an absolute filename or `undefined`. This lets a project supply its own package and path alias resolution.

```ts
import type { VueTypeOptions } from 'oxlint-plugin-kit/vue'

const options: VueTypeOptions = {
  filename: '/project/src/Panel.vue',
  resolveModule(specifier, importer) {
    if (specifier === '@form' && importer === '/project/src/Panel.vue') {
      return '/project/src/form.ts'
    }
  },
}
```

The resolver follows named, aliased, default and namespace imports, re-exports, and inline `import('./form').Form` types. It parses source files synchronously with `oxc-parser` and caches parsed modules for one helper call. It never executes imported code. Missing files, parse errors, private declarations and cyclic references can leave a type unresolved.

A typed entry's `filename` identifies the external file containing its `key`. It is undefined for local keys. An emit signature and its event literal can come from different files. Use the current macro call for diagnostics on external declarations and keep fixes within the linted source.

### Mapped and conditional types

```ts
type Form = { title?: string; count: number; internal: boolean }
type Public<T> = {
  [K in keyof T as K extends 'internal' ? never : K]-?: T[K]
}
defineProps<Public<Form>>() // title, count

type Handlers = { [K in 'save' | 'close' as `on${Capitalize<K>}`]: [] }
defineEmits<Handlers>() // onSave, onClose

type Layout<T> = T extends 'full' ? { header(): void } : { summary(): void }
defineSlots<Layout<'full' | 'short'>>() // header?, summary?
```

Mapped types enumerate finite literal unions and `keyof` results. A direct `keyof` mapping preserves optional flags. Use `?` or `+?` to add optionality and `-?` to remove it. A remapped key can use a finite template literal, `Capitalize`, `Uncapitalize`, `Uppercase`, `Lowercase`, or a conditional returning `never` to drop a name. Read the generated spelling from `field.name`. The original `TSMappedType` and its key parameter supply `node` and `key`. An unbounded key such as `string` yields `undefined`.

The resolver evaluates `extends` tests on known primitives, literals, unions, and simple object properties. A bare generic parameter distributes over union arguments. Other checks compare the whole input. When the comparison depends on an unresolved type or unsupported inference, the helper leaves that branch unresolved. It preserves known fields from adjacent intersections.

### Example rule for required props with defaults

```ts
import { defineTypedRule } from 'oxlint-plugin-kit'
import { getVuePropDefaults, getVueProps } from 'oxlint-plugin-kit/vue'

export const checkDefaults = defineTypedRule({
  meta: {
    messages: { defaults: 'Review the default for this required prop.' },
  },
  create(context) {
    const { sourceCode } = context
    return {
      CallExpression(node) {
        const defaults = getVuePropDefaults(sourceCode, node)
        if (!defaults?.size) return
        for (const prop of getVueProps(sourceCode, node, context) ?? []) {
          if (
            prop.required
            && prop.name !== undefined
            && defaults.has(prop.name)
          ) {
            const location =
              prop.kind === 'type' && prop.filename ? node : prop.key
            context.report({ node: location, messageId: 'defaults' })
          }
        }
      },
    }
  },
})
```

## Slots and destructured props

Pass a `CallExpression` to each helper. Both use the macro scope and placement checks described above.

```ts
interface Slots {
  default(): unknown
  header?: (props: { title: string }) => unknown
}
const slots = defineSlots<Slots>()
const { title: label = 'Untitled', ...rest } = defineProps<Props>()
```

`getVueSlots(sourceCode, node)` reads the type argument of `defineSlots`. It returns named properties and methods using the same type resolution as props. Each entry has `kind: 'type'`, `name`, `key`, `node` and `optional`. Here the names are `default` and `header`, and the second entry has `optional === true`. Call signatures are skipped. An empty object type yields `[]`. A missing or unresolved type yields `undefined`.

`getVuePropsDestructure(sourceCode, node)` returns `{ pattern, bindings, rest }` for a direct object binding. Visit the inner `defineProps` call even when wrapped in `withDefaults`. Other bindings and later destructuring of a props variable yield `undefined`.

- `pattern` is the original object pattern. `rest` is the optional rest element, here `...rest`.
- Each direct identifier binding retains its property as `node`. In the example, `name` is `'title'`, `local.name` is `'label'` and `defaultValue` points to the string literal. Defaults from `withDefaults` are available separately through `getVuePropDefaults`.
- Dynamic keys have an undefined `name`. Nested patterns stay in `pattern` and are skipped in `bindings`.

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

### Names, local registrations and setup

The following helpers accept the same call and export nodes as `getVueComponentOptions`. Each returns `undefined` when the requested value is missing or unresolved.

| Helper                                         | Result                                                                                                |
| ---------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `getVueComponentName(sourceCode, node)`        | The static string value of the explicit `name` option. No filename inference is applied.              |
| `getVueRegisteredComponents(sourceCode, node)` | A readonly map from local component names to the original `components` properties.                    |
| `getVueRegisteredDirectives(sourceCode, node)` | A readonly map from local directive names to the original `directives` properties.                    |
| `getVueSetupFunction(sourceCode, node)`        | The function node for the `setup` option or the first argument of `defineComponent(setup, options?)`. |

```ts
import { defineComponent } from 'vue'

export default defineComponent({
  name: 'SearchPanel',
  components: { 'search-box': SearchBox },
  directives: { focus: vFocus },
  setup() {
    return {}
  },
})
```

For this export, `getVueRegisteredComponents(sourceCode, node)?.get('search-box')?.value` points to the `SearchBox` identifier. The directive key is `focus`. Both maps preserve the declared spelling and follow static spreads. A later unknown spread or computed key discards earlier entries it might overwrite. A resolved empty object yields an empty map.

The setup lookup handles methods, function expressions, arrow functions, resolvable local const aliases and local function declarations without reassignments.
