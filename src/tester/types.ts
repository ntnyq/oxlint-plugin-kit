import type { RuleTester } from 'oxlint/plugins-dev'
import type { WithMessageData } from '../rules/message-data'
import type {
  RuleMessageIdOf,
  RuleMessagesOf,
  RuleOptionsOf,
} from '../rules/types'
import type { IsUnion } from '../shared/types'

/**
 * A rule accepted by the installed Oxlint RuleTester.
 */
export type Rule = Parameters<RuleTester['run']>[1]

/**
 * The option list accepted by Oxlint's tester.
 */
type NativeOptions = NonNullable<RuleTester.ValidTestCase['options']>

/**
 * A partial override for an object with a guaranteed default. Optional
 * properties, unions, and arrays need complete values when supplied.
 *
 * @template Value - The resolved option value to override.
 */
type OptionOverride<Value> =
  true extends IsUnion<Value>
    ? Value
    : Value extends readonly unknown[]
      ? Value
      : Value extends object
        ? {
            [Key in keyof Value]?: {} extends Pick<Value, Key>
              ? Value[Key]
              : OptionOverride<Value[Key]>
          }
        : Value

/**
 * The values a case can supply before Oxlint fills in rule defaults.
 *
 * @template Options - The options visible to the rule after applying defaults.
 */
type TestOptions<Options extends readonly unknown[]> =
  Readonly<NativeOptions> extends Options
    ? NativeOptions
    : {
        -readonly [Index in keyof Options]?: {} extends Pick<Options, Index>
          ? Options[Index]
          : OptionOverride<Options[Index]>
      } & NativeOptions

/**
 * A case with its options narrowed to the tested rule's accepted overrides.
 *
 * @template TestCase - An Oxlint valid or invalid case object.
 * @template Definition - The rule under test.
 */
type WithTestOptions<TestCase, Definition> = {
  [Key in keyof TestCase]: Key extends 'options'
    ? TestOptions<RuleOptionsOf<Definition>>
    : TestCase[Key]
}

/**
 * A native error or suggestion descriptor using the tested rule's message IDs.
 *
 * @template Descriptor - The native error or suggestion descriptor.
 * @template Definition - The rule whose message IDs and templates the
 *   descriptor uses.
 */
type TestDescriptor<Descriptor, Definition> = WithMessageData<
  {
    [Key in keyof Descriptor]: Key extends 'messageId'
      ? RuleMessageIdOf<Definition>
      : Key extends 'suggestions'
        ? TestDescriptor<RuleTester.ErrorSuggestion, Definition>[] | null
        : Descriptor[Key]
  },
  RuleMessagesOf<Definition>,
  false
>

/**
 * Oxlint's valid and invalid cases with options, error IDs and suggestion IDs
 * inferred from a typed rule. Plain rules keep Oxlint's original case types.
 *
 * @template Definition - The rule under test.
 */
export interface TestCases<Definition extends Rule = Rule> {
  /**
   * Source strings or cases expected to produce no diagnostics.
   */
  valid: (string | WithTestOptions<RuleTester.ValidTestCase, Definition>)[]

  /**
   * Cases that specify an error count or expected error details.
   */
  invalid: (WithTestOptions<
    Omit<RuleTester.InvalidTestCase, 'errors'>,
    Definition
  > & {
    errors:
      | number
      | (string | RegExp | TestDescriptor<RuleTester.Error, Definition>)[]
  })[]
}

/**
 * Options for registering a rule's test cases with Vitest.
 *
 * @template Definition - The rule used to infer the inherited test case types.
 */
export interface RunOptions<Definition extends Rule = Rule> extends TestCases<
  NoInfer<Definition>
> {
  /**
   * The rule name shown in the Vitest suite.
   */
  name: string

  /**
   * The Oxlint rule implementation to execute in each case.
   */
  rule: Definition

  /**
   * Extra tester configuration, such as parser settings for the suite. Omission
   * or `null` uses RuleTester's shared configuration.
   *
   * @default null
   */
  config?: RuleTester.Config | null
}
