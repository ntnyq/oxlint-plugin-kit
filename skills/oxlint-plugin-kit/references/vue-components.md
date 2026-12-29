# Vue component declarations

## Flag a local registration that reuses the component name

Check the explicit component name against local registration keys. For `name: 'user-card'`, `getComponentNameCandidates` tries `user-card`, `userCard`, then `UserCard`. Lookup is directional. A PascalCase input does not generate a kebab-case candidate.

Both visitors can reach the same inline options object in `export default defineComponent({...})`. Keep a set inside `create` so each file starts fresh and the rule reports each registration once.

```ts
import { defineTypedRule } from 'oxlint-plugin-kit'
import type { NodeOfType } from 'oxlint-plugin-kit'
import { run } from 'oxlint-plugin-kit/node-tester'
import {
  getComponentNameCandidates,
  getVueComponentName,
  getVueComponentOptions,
  getVueRegisteredComponents,
} from 'oxlint-plugin-kit/vue'

const rule = defineTypedRule({
  meta: {
    messages: { conflict: 'Choose a distinct local component name.' },
  },
  create({ sourceCode, report }) {
    const seen = new WeakSet<NodeOfType<'ObjectExpression'>>()

    function check(
      node: NodeOfType<'CallExpression' | 'ExportDefaultDeclaration'>,
    ) {
      const options = getVueComponentOptions(sourceCode, node)
      if (!options || seen.has(options)) return
      seen.add(options)

      const name = getVueComponentName(sourceCode, node)
      if (!name) return
      const components = getVueRegisteredComponents(sourceCode, node)
      if (!components) return

      for (const candidate of getComponentNameCandidates(name)) {
        const entry = components.get(candidate)
        if (entry) report({ node: entry.key, messageId: 'conflict' })
      }
    }

    return { CallExpression: check, ExportDefaultDeclaration: check }
  },
})

run({
  name: 'distinct-component-name',
  rule,
  valid: [
    "export default { name: 'Panel', components: { Header } }",
    "defineOptions({ name: 'Panel', components: { Panel, ...unknown } })",
    'export default { name: dynamic, components: { Panel } }',
  ],
  invalid: [
    {
      code: [
        "import { defineComponent as component } from 'vue'",
        'export default component({',
        "  name: 'user-card',",
        '  components: { UserCard: Other }',
        '})',
      ].join('\n'),
      errors: [{ messageId: 'conflict', line: 4, column: 16 }],
    },
    {
      code: "defineOptions({ name: 'Panel', components: { Panel } })",
      errors: [{ messageId: 'conflict', line: 1, column: 45 }],
    },
  ],
})
```

## Choose the declaration node

Pass the original call or export to each helper. The options object serves as the deduplication key. An options object stored in a variable is unresolved.

- For `directives: { focus: vFocus }`, `getVueRegisteredDirectives(sourceCode, node)?.get('focus')?.value` points to `vFocus`. Both registration maps preserve key spelling. Unknown spreads discard earlier entries they might replace.
- For `defineComponent(setup, { name: 'Panel' })`, `getVueSetupFunction(sourceCode, node)` follows a resolvable local function and the second argument supplies the options. A setup-only rule should also visit `defineComponent(() => render)` without requiring an options object.
- For `export default { props: ['title'], emits: { save: null } }`, `getVueProps(sourceCode, node)` yields an optional array entry and `getVueEmits(sourceCode, node)` yields an object entry. Use `entry.key` to report the literal or property key. Skip dynamic names when matching a specific spelling.

## Check a directive registration in components with setup

This project provides a shared focus directive to components with a resolvable setup function. Check default exports only and report a local override at its key. The second case exercises the function overload of `defineComponent`.

```ts
import { defineTypedRule } from 'oxlint-plugin-kit'
import { run } from 'oxlint-plugin-kit/node-tester'
import {
  getVueRegisteredDirectives,
  getVueSetupFunction,
} from 'oxlint-plugin-kit/vue'

const rule = defineTypedRule({
  meta: { messages: { focus: 'Use the shared focus directive.' } },
  create({ sourceCode, report }) {
    return {
      ExportDefaultDeclaration(node) {
        if (!getVueSetupFunction(sourceCode, node)) return
        const focus = getVueRegisteredDirectives(sourceCode, node)?.get('focus')
        if (focus) report({ node: focus.key, messageId: 'focus' })
      },
    }
  },
})

run({
  name: 'shared-focus',
  rule,
  valid: [
    'export default { directives: { focus } }',
    'export default { setup() {}, directives: { focus, ...unknown } }',
  ],
  invalid: [
    {
      code: 'export default { setup() {}, directives: { focus } }',
      errors: [{ messageId: 'focus', line: 1, column: 43 }],
    },
    {
      code: "import { defineComponent } from 'vue'; function setup() {}\nexport default defineComponent(setup, { directives: { focus } })",
      errors: [{ messageId: 'focus' }],
    },
  ],
})
```
