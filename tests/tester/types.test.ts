import type { RuleTester } from 'oxlint/plugins-dev'
import { expectTypeOf, it } from 'vitest'
import type { TypedRule } from '../../src/rules/types'
import type { Rule, RunOptions, TestCases } from '../../src/tester/types'
import type {
  RunOptions as PublicRunOptions,
  TestCases as PublicTestCases,
} from '../../src/tester/vitest'

it('requires complete overrides where Oxlint cannot fill in required fields', () => {
  type Definition = TypedRule<
    readonly [
      {
        nested: { enabled: boolean }
        optional?: { enabled: boolean }
        variant: { mode: 'a'; limit: number } | { mode: 'b'; label: string }
      },
      { enabled: boolean }?,
    ]
  >
  type ValidCase = TestCases<Definition>['valid'][number]

  expectTypeOf<{
    code: string
    options: [{ nested: {} }]
  }>().toExtend<ValidCase>()
  expectTypeOf<{
    code: string
    options: [{ optional: {} }]
  }>().not.toExtend<ValidCase>()
  expectTypeOf<{
    code: string
    options: [{ variant: { mode: 'b' } }]
  }>().not.toExtend<ValidCase>()
  expectTypeOf<{ code: string; options: [{}, {}] }>().not.toExtend<ValidCase>()
  expectTypeOf<{
    code: string
    options: [{}, { enabled: false }]
  }>().toExtend<ValidCase>()
})

it('requires complete array entries in option overrides and preserves native options', () => {
  type Definition = TypedRule<readonly [{ items: { enabled: boolean }[] }]>
  type ValidCase = TestCases<Definition>['valid'][number]

  expectTypeOf<{
    code: string
    options: [{ items: [{ enabled: true }] }]
  }>().toExtend<ValidCase>()
  expectTypeOf<{
    code: string
    options: [{ items: [{}] }]
  }>().not.toExtend<ValidCase>()
  expectTypeOf<{ code: string; options: [{ flag: true }] }>().toExtend<
    TestCases<Rule>['valid'][number]
  >()
})

it('re-exports the tester case and run option types through the Vitest adapter', () => {
  type Definition = TypedRule<readonly [boolean], 'unexpected'>

  expectTypeOf<Rule>().toEqualTypeOf<Parameters<RuleTester['run']>[1]>()
  expectTypeOf<PublicTestCases<Definition>>().toEqualTypeOf<
    TestCases<Definition>
  >()
  expectTypeOf<PublicRunOptions<Definition>>().toEqualTypeOf<
    RunOptions<Definition>
  >()
  expectTypeOf<RunOptions<Definition>['rule']>().toEqualTypeOf<Definition>()
  expectTypeOf<RunOptions<Definition>['options']>().toEqualTypeOf<
    TestCases<Definition>['invalid'][number]['options']
  >()
  expectTypeOf<RunOptions<Definition>['config']>().toEqualTypeOf<
    RuleTester.Config | null | undefined
  >()
})

it('accepts either a literal or a message ID in typed tester assertions', () => {
  type Definition = TypedRule<readonly [], 'unexpected'>
  type ErrorCase = Extract<
    TestCases<Definition>['invalid'][number]['errors'],
    unknown[]
  >[number]
  type Suggestion = NonNullable<
    Exclude<ErrorCase, string | RegExp>['suggestions']
  >[number]

  expectTypeOf<{ message: RegExp; line: 1 }>().toExtend<ErrorCase>()
  expectTypeOf<{
    messageId: 'unexpected'
    suggestions: null
  }>().toExtend<ErrorCase>()
  expectTypeOf<{
    message: string
    messageId: 'unexpected'
  }>().not.toExtend<ErrorCase>()
  expectTypeOf<{ message: string; data: {} }>().not.toExtend<ErrorCase>()
  expectTypeOf<{ line: 1 }>().not.toExtend<ErrorCase>()
  expectTypeOf<{ output: ''; desc: string }>().toExtend<Suggestion>()
  expectTypeOf<{ output: ''; messageId: 'unexpected' }>().toExtend<Suggestion>()
  expectTypeOf<{ output: '' }>().not.toExtend<Suggestion>()
  expectTypeOf<{
    output: ''
    desc: string
    messageId: 'unexpected'
  }>().not.toExtend<Suggestion>()
  expectTypeOf<{
    output: ''
    desc: string
    data: {}
  }>().not.toExtend<Suggestion>()
  expectTypeOf<TestCases<Rule>['invalid'][number]['errors']>().toEqualTypeOf<
    RuleTester.InvalidTestCase['errors']
  >()
})
