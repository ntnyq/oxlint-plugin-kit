# TypeScript resolution in Vue declarations

## Report a required slot across files

This rule flags components that require callers to provide a header slot. Read the effective `optional` flag after utility types, inheritance and unions. The underlying method can still carry its original optional marker. For props, the equivalent check uses [prop.required](./vue.md#flag-a-required-prop).

Pass the context or an options object with its filename as the third argument to resolve relative imports from the linted filename. The test writes a temporary sibling module so the rule exercises the default resolver. Report the local macro when the key comes from another file. The external key uses offsets from the imported file.

```ts
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after } from 'node:test'
import { defineTypedRule } from 'oxlint-plugin-kit'
import { run } from 'oxlint-plugin-kit/node-tester'
import type { VueTypeOptions } from 'oxlint-plugin-kit/vue'
import { getVueSlots } from 'oxlint-plugin-kit/vue'

const rule = defineTypedRule({
  meta: {
    messages: { header: 'Make the header slot optional.' },
  },
  create(context) {
    const options: VueTypeOptions = { filename: context.filename }
    return {
      CallExpression(node) {
        const slots = getVueSlots(context.sourceCode, node, options)
        for (const slot of slots ?? []) {
          if (slot.name === 'header' && !slot.optional) {
            context.report({
              node: slot.filename ? node : slot.key,
              messageId: 'header',
            })
          }
        }
      },
    }
  },
})

const dir = mkdtempSync(join(tmpdir(), 'vue-slots-'))
after(() => rmSync(dir, { recursive: true, force: true }))
const filename = join(dir, 'panel.ts')
writeFileSync(
  join(dir, 'layout.ts'),
  'export interface Layout { header?(): void }',
)

run({
  name: 'optional-header-slot',
  rule,
  valid: [
    { filename, code: "defineSlots<import('./layout').Layout>()" },
    { filename, code: 'defineSlots<Partial<{ header(): void }>>()' },
    { filename, code: 'defineSlots<{ header(): void } | { body(): void }>()' },
    { filename, code: "defineSlots<import('./missing').Layout>()" },
  ],
  invalid: [
    {
      filename,
      code: [
        "import type { Layout as Slots } from './layout'",
        'defineSlots<Required<Slots>>()',
      ].join('\n'),
      errors: [{ messageId: 'header', line: 2, column: 0 }],
    },
    {
      filename,
      code: 'interface Base { header(): void }\ninterface Slots extends Base {}\ndefineSlots<Slots>()',
      errors: [{ messageId: 'header', line: 1, column: 17 }],
    },
  ],
})
```

## Interpret resolved fields

`getVueProps`, `getVueEmits` and `getVueSlots` share the same type resolver. Omit the third argument for local analysis. For project aliases, supply a `VueTypeOptions` object with `filename` and `resolveModule(specifier, importer)`. The callback replaces the default lookup for every import, including transitive imports. Return an absolute path or `undefined`.

| Declaration                                                                                                                               | Result                                                                                                                                |
| ----------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `type Props<T> = Pick<T, keyof T>; defineProps<Props<{ id: string }>>()`                                                                  | The generic binds to the object type. The only prop is required.                                                                      |
| `defineProps<{ id: string } \| { id: string; size: number }>()`                                                                           | Both branches require `id`. Only one declares `size`, so it is optional.                                                              |
| `type Events = { names: ['save', 'close'] }; defineEmits<(e: Events['names'][number]) => void>()`                                         | Each event has its own literal key. Both entries share the function type node.                                                        |
| `type Fields<T> = { [K in keyof T as K extends 'private' ? never : K]-?: T[K] }; defineProps<Fields<{ private: string; id?: number }>>()` | The mapped type drops `private` and requires `id`. Match the generated `name` because the reporting key is the mapped type parameter. |

An empty selection such as `Pick<Props, never>` can produce an empty list. A wholly unresolved type yields `undefined`. Partial results are possible too. For example, `Missing & { id: string }` retains `id`. A rule that reports missing fields needs evidence that the declaration is complete.
