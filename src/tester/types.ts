import type { Rule as PluginRule } from '@oxlint/plugins'
import type { RuleTester } from 'oxlint/plugins-dev'
import type { WithMessageData } from '../rules/message-data'
import type {
  IsTypedRule,
  RuleMessageIdOf,
  RuleMessagesOf,
  RuleOptionsOf,
} from '../rules/types'
import type { IsUnion } from '../shared/types'

/**
 * The kit and older Oxlint testers can use different AST declarations. Accept
 * rules from either source without losing the inferred definition.
 */
export type Rule = PluginRule | Parameters<RuleTester['run']>[1]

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
 * A tester assertion matches text or a message ID. Only ID assertions accept
 * `data`. When supplied, the tester also checks the rendered message.
 *
 * @template Descriptor - The native error or suggestion descriptor.
 * @template Definition - The rule whose message IDs and templates the
 *   descriptor uses.
 * @template Text - The `message` field on errors or `desc` on suggestions.
 */
type TestDescriptor<
  Descriptor,
  Definition,
  Text extends keyof Descriptor,
> = Descriptor
  & (
    | (Required<Pick<Descriptor, Text>> & { messageId?: never; data?: never })
    | (Partial<Record<Text, never>>
        & WithMessageData<
          { messageId: RuleMessageIdOf<Definition> },
          RuleMessagesOf<Definition>,
          false
        >)
  )

/**
 * Narrows errors and their suggestions only for rules with type metadata.
 *
 * @template Definition - The rule that supplies message IDs and templates.
 */
type TestError<Definition> =
  IsTypedRule<Definition> extends true
    ? TestDescriptor<
        Omit<RuleTester.Error, 'suggestions'>,
        Definition,
        'message'
      > & {
        /**
         * Expected suggestions in report order. Use `null` to assert that there
         * are none, or omit the field to skip this check.
         */
        suggestions?:
          | TestDescriptor<RuleTester.ErrorSuggestion, Definition, 'desc'>[]
          | null
      }
    : RuleTester.Error

/**
 * Oxlint's valid and invalid cases with options, error IDs and suggestion IDs
 * inferred from a typed rule. Plain rules keep Oxlint's original case types.
 *
 * @template Definition - The rule under test.
 */
export interface TestCases<Definition extends Rule = Rule> {
  /**
   * Rule options for cases that omit their own options.
   */
  options?: TestOptions<RuleOptionsOf<Definition>>

  /**
   * Source strings or cases expected to produce no diagnostics.
   */
  valid: (string | WithTestOptions<RuleTester.ValidTestCase, Definition>)[]

  /**
   * Cases expected to report at least one diagnostic. Supply `output` when the
   * rule changes the source.
   */
  invalid: (WithTestOptions<
    Omit<RuleTester.InvalidTestCase, 'errors'>,
    Definition
  > & {
    /**
     * A positive diagnostic count or a nonempty list of expectations in source
     * order. Strings and regular expressions match diagnostic text.
     */
    errors: number | (string | RegExp | TestError<Definition>)[]
  })[]
}

/**
 * Options for registering a rule's test cases with a test framework.
 *
 * @template Definition - The rule used to infer the inherited test case types.
 */
export interface RunOptions<Definition extends Rule = Rule> extends TestCases<
  NoInfer<Definition>
> {
  /**
   * The rule name shown in the suite.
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
