import assert from 'node:assert/strict'
import { expectTypeOf } from 'vitest'
import { defineTypedRule } from '../../src'
import { run } from '../../src/tester/vitest'
import {
  getVueProps,
  getVueSlots,
  getVueEmits,
  getDefineProps,
  getDefineEmits,
  getVuePropDefaults,
} from '../../src/vue'

run({
  name: 'local Vue declaration types',
  rule: defineTypedRule({
    createOnce(context) {
      return {
        CallExpression(node) {
          const { sourceCode } = context
          const props = getVueProps(sourceCode, node)
          const emits = getVueEmits(sourceCode, node)

          if (getDefineProps(sourceCode, node)) {
            assert.equal(emits, undefined)
          } else if (getDefineEmits(sourceCode, node)) {
            assert.equal(props, undefined)
          }

          const slots = getVueSlots(sourceCode, node)

          if (slots) {
            const names = slots.map(slot => {
              expectTypeOf(slot.optional).toEqualTypeOf<boolean>()

              return slot.name + (slot.optional ? '?' : '')
            })

            context.report({ node, message: 'slots:' + names.join(',') })
          }

          if (props) {
            const defaults = getVuePropDefaults(sourceCode, node)
            const names = props.map(prop => {
              assert.equal(prop.kind, 'type')
              expectTypeOf(prop.node.type).toEqualTypeOf<
                'TSPropertySignature' | 'TSMethodSignature' | 'TSMappedType'
              >()
              assert.equal(prop.key, prop.node.key)
              assert.equal(prop.required, !prop.optional)
              const value = prop.name && defaults?.get(prop.name)

              return `${prop.name}${prop.required ? '' : '?'}${value ? '=' + sourceCode.getText(value) : ''}`
            })

            context.report({ node, message: 'props:' + names.join(',') })
          }

          if (emits) {
            const names = emits.map(event => {
              assert.equal(event.kind, 'type')
              assert.ok(event.key.start < event.key.end)

              return event.name
            })

            context.report({ node, message: 'emits:' + names.join(',') })
          }
        },
      }
    },
  }),
  valid: [
    {
      filename: 'a.ts',
      code: 'defineProps<{ [K in string]: number }>(); defineSlots<{ [K in Unknown]: any }>()',
    },
    {
      filename: 'a.ts',
      code: 'type Choose<T> = T extends string ? {yes: string} : {no: number}; defineProps<Choose<Missing>>()',
    },
    {
      filename: 'a.ts',
      code: "import type {Props, Events} from './other'; defineProps<Props>(); defineEmits<Events>()",
    },
    {
      filename: 'a.ts',
      code: 'type A = B; type B = A; defineProps<A>(); defineEmits<B>()',
    },
    {
      filename: 'a.ts',
      code: 'function f(){interface Props { hidden: number }}; defineProps<Props>()',
    },
    {
      filename: 'a.ts',
      code: "import type { Pick } from './custom'; defineProps<Pick<{ a: string }, 'a'>>()",
    },
    {
      filename: 'a.ts',
      code: "type P = { a: string }; defineProps<Omit<P, Unknown>>(); defineSlots<P['missing']>()",
    },
    {
      filename: 'a.ts',
      code: 'type Loop<T> = Loop<T>; defineProps<Loop<{}>>()',
    },
    {
      filename: 'a.ts',
      code: 'const Events = { save: null }; defineEmits<Events>()',
    },
  ],
  invalid: [
    {
      filename: 'a.ts',
      code: `type Options = { a: string; b?: number }
        type Copy<T> = { readonly [K in keyof T]: T[K] }
        type Force<T> = { [K in keyof T]-?: T[K] }
        defineProps<Copy<Options>>()
        defineProps<Force<Options>>()`,
      errors: [{ message: 'props:a,b?' }, { message: 'props:a,b' }],
    },
    {
      filename: 'a.ts',
      code: "type Events = { [K in 'save' | 'close' as `on${Capitalize<K>}`]: [] }; defineEmits<Events>()",
      errors: [{ message: 'emits:onSave,onClose' }],
    },
    {
      filename: 'a.ts',
      code: `type Hide<T> = { [K in keyof T as K extends 'skip' ? never : K]+?: T[K] }
        defineSlots<Hide<{ header(): void; skip(): void; body(): void }>>()`,
      errors: [{ message: 'slots:header?,body?' }],
    },
    {
      filename: 'a.ts',
      code: `type Nested<T> = { [K in keyof T]: T[K] }
        defineProps<Nested<{ a: { x: number }; b: { y: number } }>['b']>()`,
      errors: [{ message: 'props:y' }],
    },
    {
      filename: 'a.ts',
      code: `type Mode<T> = T extends 'full' ? { id: string; name: string } : { id: string; short: boolean }
        defineProps<Mode<'full' | 'short'>>()
        defineProps<Mode<'short'>>()`,
      errors: [
        { message: 'props:id,name?,short?' },
        { message: 'props:id,short' },
      ],
    },
    {
      filename: 'a.ts',
      code: `type Check<T> = T extends { enabled: true } ? { yes: [] } : { no: [] }
        defineEmits<Check<{ enabled: false }>>()
        defineEmits<Check<{ enabled: true; extra: string }>>()`,
      errors: [{ message: 'emits:no' }, { message: 'emits:yes' }],
    },
    {
      filename: 'a.ts',
      code: `type PickStrings<T> = { [K in keyof T as T[K] extends string ? K : never]: T[K] }
        defineProps<PickStrings<{ title: string; count: number; status: 'active' }>>()`,
      errors: [{ message: 'props:title,status' }],
    },
    {
      filename: 'a.ts',
      code: `type Select<T> = T extends number ? 'number' : 'other'
        defineEmits<(name: Select<1 | 'one'>) => void>()`,
      errors: [{ message: 'emits:number,other' }],
    },
    {
      filename: 'a.ts',
      code: `type Empty = { [K in never]: unknown }
        defineProps<Empty>()
        defineProps<('yes' | 'no') extends 'yes' ? { yes: true } : { no: true }>()`,
      errors: [{ message: 'props:' }, { message: 'props:no' }],
    },
    {
      filename: 'a.ts',
      code: `type Value = { id?: number; a: string } | { id: string; b: string }
        defineProps<Required<Value>>()
        defineProps<Pick<Value, keyof Value>>()`,
      errors: [{ message: 'props:id,a?,b?' }, { message: 'props:id?' }],
    },
    {
      filename: 'a.ts',
      code: `type Row<T> = { value: T }
        type Data = readonly Row<{ count: number }>[]
        defineProps<Data[number]['value']>()
        defineEmits<(event: ['add', 'remove'][number]) => void>()`,
      errors: [{ message: 'props:count' }, { message: 'emits:add,remove' }],
    },
    {
      filename: 'a.ts',
      code: `type Id<T> = T
        type Wrap<T> = Id<T>
        type X = { value: { name: string } }
        defineProps<Wrap<Wrap<X>>['value']>()`,
      errors: [{ message: 'props:name' }],
    },
    {
      filename: 'a.ts',
      code: `type Keys = never
        type Props = { x: number }
        defineProps<Pick<Props, Keys>>()
        defineProps<Omit<Props, Keys>>()`,
      errors: [{ message: 'props:' }, { message: 'props:x' }],
    },
    {
      filename: 'a.ts',
      code: `type A = { foo: string } | Unknown
        defineProps<A & { fixed: number }>()`,
      errors: [{ message: 'props:foo?,fixed' }],
    },
    {
      filename: 'a.ts',
      code: `interface Base<T> { (event: T): void }
        type Left = Base<'refresh'>
        interface Right extends Left {}
        defineEmits<Left & Right>()`,
      errors: [{ message: 'emits:refresh' }],
    },
    {
      filename: 'a.ts',
      code: `type Props = {a: number; id: string; c?: string} | {b: number; id: string; c: string}
        defineProps<Props>()`,
      errors: [{ message: 'props:a?,id,c?,b?' }],
    },
    {
      filename: 'a.ts',
      code: `type Id<T> = T
        type Wrap<T, U = T> = Id<U>
        defineProps<Wrap<Id<{id: string}>> & Wrap<{}, {name: string}>>()`,
      errors: [{ message: 'props:id,name' }],
    },
    {
      filename: 'a.ts',
      code: `interface Base<T> { data: T }
        interface Derived<T = { a: string }> extends Base<T> {}
        defineProps<Derived['data'] & Derived<{ b?: string }>['data']>()`,
      errors: [{ message: 'props:a,b?' }],
    },
    {
      filename: 'a.ts',
      code: `type Fields = { a: string; b?: string; c: number }
        type Keys = 'b' | 'a'
        defineProps<Partial<Pick<Fields, Keys>> & Required<Omit<Fields, 'a' | 'c'>>>()`,
      errors: [{ message: 'props:a?,b' }],
    },
    {
      filename: 'a.ts',
      code: `type Fields = { a: string; b?: boolean }
        interface P extends Required<Fields> { c?: string }
        defineProps<P>()`,
      errors: [{ message: 'props:a,b,c?' }],
    },
    {
      filename: 'a.ts',
      code: `type Partial<T> = T & { extra: number }
        defineProps<Partial<{a:string}>>()`,
      errors: [{ message: 'props:a,extra' }],
    },
    {
      filename: 'a.ts',
      code: `type Data = {one: {id: number; a: string}; two: {id: number; b: number}}
        type Select<T, K extends keyof T = keyof T> = T[K]
        defineProps<Select<Data>>()`,
      errors: [{ message: 'props:id,a?,b?' }],
    },
    {
      filename: 'a.ts',
      code: `type Name<T = 'cancel'> = T
        interface Event<T> { (event: T): void }
        type Actions = { names: 'save' | Name }
        defineEmits<Event<Actions['names']> & Event<'close'>>()`,
      errors: [{ message: 'emits:save,cancel,close' }],
    },
    {
      filename: 'a.ts',
      code: `type Events = { save: []; reset: [] }
        defineEmits<Omit<Events, 'reset'> | { close: []; save: [] }>()`,
      errors: [{ message: 'emits:save,close' }],
    },
    {
      filename: 'a.ts',
      code: `type Layout<T> = { slots: T }
        type Slots = { default(): any; title?(): any; skipped(): any }
        defineSlots<Partial<Pick<Layout<Slots>['slots'], 'default'>> & Required<Pick<Slots, 'title'>>>()`,
      errors: [{ message: 'slots:default?,title' }],
    },
    {
      filename: 'a.ts',
      code: `type Row = [{ value: { text: string } }, { value: { count: number } }]
        defineProps<Row[0 | 1]['value']>()`,
      errors: [{ message: 'props:text?,count?' }],
    },
    {
      filename: 'a.ts',
      code: `type Parts = { inner: { a: string } } & { inner: { b: number } }
        defineProps<Parts['inner']>()`,
      errors: [{ message: 'props:a,b' }],
    },
    {
      filename: 'a.ts',
      code: `
        type Action = 'change'
        interface Events {
          (e: Action, value: number): void
          (e: Action, value: string): void
        }
        defineEmits<Events>()
      `,
      errors: [{ message: 'emits:change,change' }],
    },
    {
      filename: 'a.ts',
      code: `
        withDefaults(defineProps<Props>(), { title: 'Hello' })
        type Props = Alias
        type Alias = (Base & { count: number })
        export interface Base { title?: string; focus?(): void }
      `,
      errors: [{ message: "props:title?='Hello',focus?,count" }],
    },
    {
      filename: 'a.ts',
      code: `
        interface Root { id?: string }
        interface Left extends Root { left: number }
        type Right = Root & { right?: number }
        interface Props extends Left, Right { id: string; own: boolean }
        interface Props { more: string }
        defineProps<Props>()
      `,
      errors: [{ message: 'props:id,left,right?,own,more' }],
    },
    {
      filename: 'a.ts',
      code: `
        type Base = { a: number; b?: boolean }
        type Flags = { a?: number; b: boolean }
        defineProps<Base & (Flags & { c?: string })>()
      `,
      errors: [{ message: 'props:a,b,c?' }],
    },
    {
      filename: 'a.ts',
      code: `
        type Action = 'save' | 'cancel'
        interface Base { (event: Action): void }
        type More = (event: 'close', id: number) => void
        interface Events extends Base { (event: 'open'): void }
        type All = Events & More
        defineEmits<All>()
      `,
      errors: [{ message: 'emits:save,cancel,open,close' }],
    },
    {
      filename: 'a.ts',
      code: `
        type Shared = { save: [id:number] }
        interface Events extends Shared { 'update:modelValue': [value: string] }
        defineEmits<Shared & Events & { cancel: [] }>()
      `,
      errors: [{ message: 'emits:save,update:modelValue,cancel' }],
    },
    {
      filename: 'a.ts',
      code: `
        import type { External } from './other'
        interface Props extends External { local?: string }
        type Events = External & { change: [] }
        defineProps<Props>()
        defineEmits<Events>()
      `,
      errors: [{ message: 'props:local?' }, { message: 'emits:change' }],
    },
    {
      filename: 'a.ts',
      code: `
        interface A extends B { a: string }
        interface B extends A { b: string }
        defineProps<A>()
        defineEmits<B>()
      `,
      errors: [{ message: 'props:b,a' }, { message: 'emits:a,b' }],
    },
    {
      filename: 'a.ts',
      code: 'interface Empty {} type Alias = Empty; defineProps<Empty>(); defineEmits<Alias>()',
      errors: [{ message: 'props:' }, { message: 'emits:' }],
    },
  ],
})
