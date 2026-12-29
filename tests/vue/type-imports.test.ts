import assert from 'node:assert/strict'
import { basename, join } from 'node:path'
import { defineTypedRule } from '../../src'
import { run } from '../../src/tester/vitest'
import { getVueProps, getVueSlots, getVueEmits } from '../../src/vue'

run({
  name: 'Vue imported declaration types',
  rule: defineTypedRule({
    create({ sourceCode, report, filename }) {
      const options = {
        filename: join(import.meta.dirname, 'Component.vue'),
        ...(filename.endsWith('alias.ts') && {
          resolveModule(specifier: string, importer: string) {
            assert.equal(importer, join(import.meta.dirname, 'Component.vue'))

            return specifier === '@model'
              ? join(import.meta.dirname, 'fixtures/base.ts')
              : undefined
          },
        }),
      }

      return {
        CallExpression(node) {
          const fields =
            getVueProps(sourceCode, node, options)
            ?? getVueEmits(sourceCode, node, options)
            ?? getVueSlots(sourceCode, node, options)

          if (fields) {
            const names = fields.map(field => {
              assert.equal(field.kind, 'type')
              assert.ok(field.node.parent)
              const file = field.filename ? basename(field.filename) : 'local'

              return file + '/' + field.name
            })

            report({ node, message: names.join(',') })
          }
        },
      }
    },
  }),
  valid: [
    {
      filename: 'x.ts',
      code: "defineProps<import('./fixtures/cycle-a').Missing>()",
    },
    {
      filename: 'x.ts',
      code: "import type { Base } from '@model'; defineProps<Base>()",
    },
    {
      filename: 'x.ts',
      code: "import type { Missing } from './fixtures'; defineProps<Missing>()",
    },
    { filename: 'x.ts', code: "defineProps<import('./missing').Props>()" },
    {
      filename: 'x.ts',
      code: "import type { Card } from './fixtures/card'; defineProps<Card>()",
    },
  ],
  invalid: [
    {
      filename: 'alias.ts',
      code: "import type { Base } from '@model'; defineProps<Base>()",
      errors: [{ message: 'base.ts/id' }],
    },
    {
      filename: 'x.ts',
      code: "defineProps<import('./fixtures/cycle-b').Local>()",
      errors: [{ message: 'cycle-a.ts/ok' }],
    },
    {
      filename: 'x.ts',
      code: "import type { Base } from './fixtures'; defineProps<Base & (Missing extends string ? { foo: string } : { bar: string })>()",
      errors: [{ message: 'base.ts/id' }],
    },
    {
      filename: 'x.ts',
      code: "import type { CardProps as P } from './fixtures'; defineProps<P & { extra: string }>()",
      errors: [{ message: 'base.ts/id,card.ts/value,local/extra' }],
    },
    {
      filename: 'x.ts',
      code: "import type * as T from './fixtures'; defineProps<T.CardProps<{ custom:string }>['value']>()",
      errors: [{ message: 'local/custom' }],
    },
    {
      filename: 'x.ts',
      code: "import type Slots from './fixtures'; defineSlots<Slots>()",
      errors: [{ message: 'card.ts/header' }],
    },
    {
      filename: 'x.ts',
      code: "defineEmits<import('./fixtures/card.js').Events>()",
      errors: [{ message: 'base.ts/open,base.ts/close' }],
    },
    {
      filename: 'x.ts',
      code: "import { CardProps } from './fixtures'; defineProps<CardProps['value']>()",
      errors: [{ message: 'card.ts/label' }],
    },
  ],
})
