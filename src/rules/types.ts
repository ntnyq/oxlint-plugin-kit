import type {
  Context,
  Diagnostic,
  Options as OxlintOptions,
  Rule,
  Suggestion,
} from '@oxlint/plugins'
import type { DeepReadonly } from '../shared/types'
import type { MessageDataFor, WithMessageData } from './message-data'

/**
 * The readonly option list or tuple supplied by a rule author.
 */
export type RuleOptions = readonly unknown[]

/**
 * Oxlint's readonly option list for rules without an explicit tuple.
 */
export type OxlintRuleOptions = Readonly<OxlintOptions>

/**
 * A type-only key for associating a rule with its options and messages.
 */
declare const ruleTypes: unique symbol

/**
 * Whether a rule carries this package's type metadata.
 *
 * @template Definition - The rule type to check for the `ruleTypes` key.
 */
export type IsTypedRule<Definition> = typeof ruleTypes extends keyof Definition
  ? true
  : false

/**
 * An Oxlint rule that carries its option and message ID types.
 *
 * @template Options - The explicit options tuple, or `undefined` for Oxlint's
 *   standard option list.
 * @template MessageId - The keys declared in the rule's `meta.messages`.
 * @template Messages - The inferred message templates, if available.
 */
export type TypedRule<
  Options extends RuleOptions | undefined = RuleOptions | undefined,
  MessageId extends string = string,
  Messages extends Record<string, string> = Record<string, string>,
> = Rule & {
  /**
   * Type information used by the rule and tester helpers. The definition
   * helpers leave the runtime rule object unchanged.
   */
  readonly [ruleTypes]?: {
    options: Options
    messageId: MessageId
    messages: Messages
  }
}

/**
 * The resolved options tuple of a typed rule, or Oxlint's standard options type
 * for a plain rule.
 *
 * @template Definition - The rule to inspect.
 */
export type RuleOptionsOf<Definition> = Definition extends {
  readonly [ruleTypes]?: {
    options: infer Options extends RuleOptions | undefined
  }
}
  ? undefined extends Options
    ? OxlintRuleOptions
    : Exclude<Options, undefined>
  : OxlintRuleOptions

/**
 * The message IDs of a typed rule, or `string` for a plain rule.
 *
 * @template Definition - The rule to inspect.
 */
export type RuleMessageIdOf<Definition> = Definition extends {
  readonly [ruleTypes]?: { messageId: infer MessageId extends string }
}
  ? MessageId
  : string

/**
 * The message templates preserved by a typed rule, or widened strings when the
 * rule has no inferred templates.
 *
 * @template Definition - The rule whose templates to inspect.
 */
export type RuleMessagesOf<Definition> = Definition extends {
  readonly [ruleTypes]?: {
    messages: infer Messages extends Record<string, string>
  }
}
  ? Messages
  : Record<string, string>

/**
 * Narrows message IDs in a diagnostic or suggestion while preserving its
 * required fields and other accepted values.
 *
 * @template Descriptor - An Oxlint diagnostic or suggestion shape.
 * @template MessageId - The message keys accepted by the rule.
 * @template Messages - The templates used to check suggestion interpolation.
 */
type WithMessageId<
  Descriptor,
  MessageId extends string,
  Messages extends Record<string, string>,
> = Descriptor extends unknown
  ? {
      [Key in keyof Descriptor]: Key extends 'messageId'
        ? MessageId | Exclude<Descriptor[Key], string>
        : Key extends 'suggest'
          ? | WithMessageData<
                WithMessageId<Suggestion, MessageId, Messages>,
                Messages,
                true
              >[]
            | Exclude<Descriptor[Key], Suggestion[]>
          : Descriptor[Key]
    }
  : never

/**
 * An Oxlint diagnostic whose message and suggestion IDs belong to the rule.
 * When a template has known placeholders, supply each one in `data`.
 *
 * @template MessageId - The keys declared in the rule's `meta.messages`.
 * @template Messages - The inferred message templates, if available.
 */
export type RuleDiagnostic<
  MessageId extends string = string,
  Messages extends Record<string, string> = Record<MessageId, string>,
> = WithMessageData<
  WithMessageId<Diagnostic, MessageId, Messages>,
  Messages,
  true
> &
  ({ message: string } | { messageId: MessageId })

/**
 * An Oxlint context with a typed options tuple and diagnostic message IDs.
 *
 * @template Options - The readonly option list or tuple passed to the rule.
 * @template MessageId - The keys declared in the rule's `meta.messages`.
 * @template Messages - The inferred message templates, if available.
 */
export interface RuleContext<
  Options extends RuleOptions = OxlintRuleOptions,
  MessageId extends string = string,
  Messages extends Record<string, string> = Record<MessageId, string>,
> extends Omit<Context, 'options' | 'report'> {
  /**
   * The current file's deeply frozen rule options after Oxlint applies
   * defaults. With `RuleContext<readonly [enabled: boolean]>`, `options[0]` is
   * a boolean.
   */
  readonly options: DeepReadonly<Options>

  /**
   * Reports a diagnostic and checks its interpolation data against the selected
   * message ID. For a union of IDs, supply the keys used by any of the possible
   * messages.
   *
   * @example
   *   Report a diagnostic for the template `'Unexpected {{ name }}.'`.
   *   ```typescript
   *   // Inside an Identifier visitor for debug.
   *   context.report({ node, messageId: 'unexpected', data: { name: node.name } })
   *   // Reports "Unexpected debug."
   *   ```
   *
   * @template Id - The message ID selected by the diagnostic.
   * @param diagnostic - The location, message ID, and any interpolation data or
   *   edits.
   * @returns No value. Oxlint records the diagnostic for the current file.
   */
  report<Id extends MessageId>(
    this: void,
    diagnostic: WithMessageId<Diagnostic, MessageId, Messages> & {
      messageId: Id
    } & MessageDataFor<Messages, NoInfer<Id>, true>,
  ): void

  /**
   * Reports a diagnostic with a literal message or a message ID from the rule.
   *
   * @example
   *   Report a diagnostic with a literal message.
   *   ```typescript
   *   // Inside a DebuggerStatement visitor.
   *   context.report({ node, message: 'Remove this debugger statement.' })
   *   ```
   *
   * @param diagnostic - The diagnostic location, message, and optional edits.
   * @returns No value. Oxlint records the diagnostic for the current file.
   */
  report(this: void, diagnostic: RuleDiagnostic<MessageId, Messages>): void
}
