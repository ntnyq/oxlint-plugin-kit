import { describe, expectTypeOf, it } from 'vitest'
import type {
  DeepReadonly,
  IsUnion,
  SingleStringLiteral,
} from '../../src/shared/types'

describe('IsUnion', () => {
  it('detects unions of literals and objects', () => {
    expectTypeOf<IsUnion<'read' | 'write'>>().toEqualTypeOf<true>()
    expectTypeOf<
      IsUnion<{ file: string } | { url: string }>
    >().toEqualTypeOf<true>()
  })

  it('returns false for a single type and preserves never', () => {
    expectTypeOf<IsUnion<'read'>>().toEqualTypeOf<false>()
    expectTypeOf<IsUnion<string>>().toEqualTypeOf<false>()
    expectTypeOf<IsUnion<{ file: string }>>().toEqualTypeOf<false>()
    expectTypeOf<IsUnion<never>>().toBeNever()
  })
})

describe('SingleStringLiteral', () => {
  it('preserves a string literal, including an empty string', () => {
    expectTypeOf<SingleStringLiteral<'read'>>().toEqualTypeOf<'read'>()
    expectTypeOf<SingleStringLiteral<''>>().toEqualTypeOf<''>()
  })

  it('rejects broad strings, unions and template patterns', () => {
    expectTypeOf<SingleStringLiteral<string>>().toBeNever()
    expectTypeOf<SingleStringLiteral<'read' | 'write'>>().toBeNever()
    expectTypeOf<SingleStringLiteral<`item-${number}`>>().toBeNever()
  })
})

describe('DeepReadonly', () => {
  it('makes nested objects and array elements readonly', () => {
    expectTypeOf<
      DeepReadonly<{ config: { entries?: { name: string }[] } }>
    >().toEqualTypeOf<{
      readonly config: {
        readonly entries?: readonly { readonly name: string }[]
      }
    }>()
  })

  it('preserves tuple positions and optional elements', () => {
    expectTypeOf<DeepReadonly<[{ enabled: boolean }, number?]>>().toEqualTypeOf<
      readonly [{ readonly enabled: boolean }, number?]
    >()
  })

  it('preserves the variants of a discriminated union', () => {
    expectTypeOf<
      DeepReadonly<{ mode: 'on'; flags: boolean[] } | { mode: 'off' }>
    >().toEqualTypeOf<
      | { readonly mode: 'on'; readonly flags: readonly boolean[] }
      | { readonly mode: 'off' }
    >()
  })

  it('preserves primitive values', () => {
    expectTypeOf<DeepReadonly<'read' | 1 | false | null>>().toEqualTypeOf<
      'read' | 1 | false | null
    >()
  })
})
