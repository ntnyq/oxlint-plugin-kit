import type { RuleMeta, Visitor, VisitorWithHooks } from '@oxlint/plugins'
import type { MessageIdFor } from './message-data'
import type { RuleSchemaOptions, RuleTupleSchema } from './schema'
import type {
  OxlintRuleOptions,
  RuleContext,
  RuleOptions,
  TypedRule,
} from './types'

/**
 * Default values that match the rule's option shape and Oxlint's JSON types.
 *
 * @template Options - The option list or tuple used by the rule.
 */
type RuleDefaults<Options extends RuleOptions> = Options & OxlintRuleOptions

/**
 * A schema for the entire options array, or `false` to skip validation.
 * Excluding iterables prevents a positional schema from matching the JSON
 * Schema index signature.
 */
type NonPositionalSchema =
  | false
  | (RuleTupleSchema[number] & {
      [Symbol.iterator]?: never
      type?: 'array' | readonly string[]
    })

/**
 * Each known default needs a corresponding position in a shorthand schema.
 * A list of unknown length still needs at least one position.
 *
 * @template Defaults - The defaults whose indices the schema must cover.
 */
type SchemaForDefaults<Defaults extends RuleOptions> =
  | NonPositionalSchema
  | (readonly [RuleTupleSchema[number], ...RuleTupleSchema] & {
      [
        Key in keyof Defaults as Key extends `${number}` ? Key : never
      ]: RuleTupleSchema[number]
    })

/**
 * The lifecycle hooks with the effective options and diagnostic contract.
 * Oxlint uses `createOnce` when both hooks are present. Read file-specific
 * options in its returned hooks or visitors.
 *
 * @template Options - The options visible to the rule after applying defaults.
 * @template MessageId - The rule's diagnostic message IDs.
 * @template Messages - The templates that define each message's interpolation keys.
 */
type RuleLifecycle<
  Options extends RuleOptions,
  MessageId extends string,
  Messages extends Record<string, string>,
> =
  | {
      create(
        context: RuleContext<Options, NoInfer<MessageId>, NoInfer<Messages>>,
      ): Visitor
      createOnce?: never
    }
  | {
      create?(
        context: RuleContext<Options, NoInfer<MessageId>, NoInfer<Messages>>,
      ): Visitor
      createOnce(
        context: RuleContext<Options, NoInfer<MessageId>, NoInfer<Messages>>,
      ): VisitorWithHooks
    }

/**
 * A rule definition with metadata and defaults for required options.
 *
 * @template Options - The effective option types and the shape required for defaults.
 * @template MessageId - The keys that must be present in the message map.
 * @template Defaults - The defaults supplied for this definition.
 * @template Messages - The templates available for checking interpolation.
 */
type RuleDefinition<
  Options extends RuleOptions,
  MessageId extends string,
  Defaults extends RuleOptions = Options,
  Messages extends Record<string, string> = Record<MessageId, string>,
> = {
  meta?: Omit<RuleMeta, 'messages' | 'defaultOptions' | 'schema'> & {
    messages?: Messages & Record<MessageId, string>
  } & (
      | {
          defaultOptions?: readonly []
          schema?: NonPositionalSchema | RuleTupleSchema
        }
      | {
          defaultOptions: RuleDefaults<Options> & Defaults
          schema: SchemaForDefaults<NoInfer<Defaults>>
        }
    )
} & ([] extends Options
  ? unknown
  : { meta: { defaultOptions: NoInfer<RuleDefaults<Options>> } })
  & ([MessageId] extends [never]
    ? unknown
    : { meta: { messages: Record<NoInfer<MessageId>, string> } })
  & RuleLifecycle<Options, MessageId, Messages>

/**
 * A definition whose message templates can be inferred from its metadata.
 *
 * @template Options - The effective options used by the rule.
 * @template Messages - The literal message map required on the definition.
 * @template Defaults - The defaults supplied for this definition.
 */
type RuleWithMessages<
  Options extends RuleOptions,
  Messages extends Record<string, string>,
  Defaults extends RuleOptions,
> = RuleDefinition<Options, MessageIdFor<Messages>, Defaults, Messages> & {
  meta: { messages: Messages }
}

/**
 * The curried rule definition helper with contextual options and messages.
 *
 * @template Options - The readonly options tuple fixed by the outer call.
 */
interface DefineWithOptions<Options extends RuleOptions> {
  /**
   * Defines a rule and keeps enough information to check message interpolation.
   *
   * @template Messages - The message templates inferred from the rule metadata.
   * @template Defaults - The defaults checked against the positional schema.
   * @param rule - The rule definition with a message map.
   * @returns The original rule with its options, message IDs, and templates preserved.
   *
   * @example
   * ```typescript
   * import { defineTypedRule } from 'oxlint-plugin-kit'
   *
   * const define = defineTypedRule<readonly []>()
   * define({
   *   meta: { messages: { unexpected: 'Unexpected {{ name }}.' } },
   *   create({ report }) {
   *     return {
   *       DebuggerStatement(node) {
   *         // The template requires a value for name.
   *         report({ node, messageId: 'unexpected', data: { name: 'debugger' } })
   *       },
   *     }
   *   },
   * })
   * ```
   */
  <
    const Messages extends Record<string, string>,
    const Defaults extends RuleOptions = Options,
  >(
    rule: RuleWithMessages<Options, Messages, Defaults>,
  ): TypedRule<Options, MessageIdFor<Messages>, Messages>

  /**
   * Defines a rule with no message IDs or with an explicit message ID type.
   *
   * @template MessageId - The keys expected in the rule's message map.
   * @template Defaults - The defaults checked against the positional schema.
   * @param rule - The definition checked against the fixed options tuple.
   * @returns The original rule with its options and message ID type preserved.
   *
   * @example
   * ```typescript
   * import { defineTypedRule } from 'oxlint-plugin-kit'
   *
   * const define = defineTypedRule<readonly []>()
   * const definition = {
   *   meta: { messages: { unexpected: 'Unexpected debugger.' } },
   *   create: () => ({}),
   * }
   * define<'unexpected'>(definition) === definition // true
   * ```
   */
  <
    MessageId extends string = never,
    const Defaults extends RuleOptions = Options,
  >(
    rule: RuleDefinition<Options, MessageId, Defaults>,
  ): TypedRule<Options, MessageId>
}

/**
 * Checks a rule definition and infers message IDs from its metadata.
 *
 * @template Messages - The templates inferred from the rule's `meta.messages`.
 * @template Defaults - The defaults checked against the positional schema.
 * @param rule - The definition to type-check, using Oxlint's standard option type.
 * @returns The original Oxlint rule with its message ID type preserved.
 *
 * @example
 * ```typescript
 * import { defineTypedRule } from 'oxlint-plugin-kit'
 *
 * export const noDebugger = defineTypedRule({
 *   meta: { messages: { unexpectedDebugger: 'Unexpected debugger statement.' } },
 *   create(context) {
 *     return {
 *       DebuggerStatement(node) {
 *         context.report({ node, messageId: 'unexpectedDebugger' })
 *       },
 *     }
 *   },
 * })
 * ```
 */
export function defineTypedRule<
  const Messages extends Record<string, string>,
  const Defaults extends RuleOptions = OxlintRuleOptions,
>(
  rule: RuleWithMessages<OxlintRuleOptions, Messages, Defaults>,
): TypedRule<undefined, MessageIdFor<Messages>, Messages>

/**
 * Checks a rule with Oxlint's standard options and no inferred message templates.
 *
 * @template MessageId - The explicitly supplied message ID type, when used.
 * @template Defaults - The defaults checked against the positional schema.
 * @param rule - The definition to type-check.
 * @returns The original rule with its message ID type preserved.
 *
 * @example
 * ```typescript
 * import { defineTypedRule } from 'oxlint-plugin-kit'
 *
 * const definition = { create: () => ({}) }
 * defineTypedRule(definition) === definition // true
 * ```
 */
export function defineTypedRule<
  MessageId extends string = never,
  const Defaults extends RuleOptions = OxlintRuleOptions,
>(
  rule: RuleDefinition<OxlintRuleOptions, MessageId, Defaults>,
): TypedRule<undefined, MessageId>

/**
 * Checks a rule definition with explicit options and message ID types.
 *
 * @template Options - The readonly options tuple to expose on the rule context.
 * @template MessageId - The keys required in the rule's `meta.messages`.
 * @template Defaults - The defaults checked against the positional schema.
 * @param rule - The definition to type-check with the specified types.
 * @returns The original Oxlint rule with both types preserved.
 *
 * @example
 * ```typescript
 * import { defineTypedRule } from 'oxlint-plugin-kit'
 *
 * const rule = defineTypedRule<readonly [enabled: boolean], 'unexpected'>({
 *   meta: {
 *     schema: [{ type: 'boolean' }],
 *     defaultOptions: [true],
 *     messages: { unexpected: 'Unexpected debugger statement.' },
 *   },
 *   create(context) {
 *     return {
 *       DebuggerStatement(node) {
 *         if (context.options[0]) {
 *           context.report({ node, messageId: 'unexpected' })
 *         }
 *       },
 *     }
 *   },
 * })
 * ```
 */
export function defineTypedRule<
  Options extends RuleOptions,
  MessageId extends string,
  const Defaults extends RuleOptions = Options,
>(
  rule: NoInfer<RuleDefinition<Options, MessageId, Defaults>> & {
    meta?: { defaultOptions?: Defaults }
  },
): TypedRule<Options, MessageId>

/**
 * Creates a rule definition helper for a specific options tuple.
 * Required tuple entries must be present in the rule's default options.
 * Empty tuples and tuples with only optional entries can omit defaults.
 *
 * @template Options - The readonly options tuple to expose on the rule context.
 * @returns A function that infers message IDs from a rule definition and
 *   returns the original rule with its options and message ID types preserved.
 *
 * @example
 * ```typescript
 * import { defineTypedRule } from 'oxlint-plugin-kit'
 *
 * export const noDebugger = defineTypedRule<readonly [enabled: boolean]>()({
 *   meta: {
 *     schema: [{ type: 'boolean' }],
 *     defaultOptions: [true],
 *     messages: { unexpectedDebugger: 'Unexpected debugger statement.' },
 *   },
 *   createOnce(context) {
 *     return {
 *       DebuggerStatement(node) {
 *         if (context.options[0]) {
 *           context.report({ node, messageId: 'unexpectedDebugger' })
 *         }
 *       },
 *     }
 *   },
 * })
 * ```
 */
export function defineTypedRule<
  Options extends RuleOptions,
>(): DefineWithOptions<Options>

/**
 * Implements the direct and options-tuple forms of the rule definition helper.
 *
 * @param [rule] - The rule definition to return in the direct form.
 * @returns The supplied definition or an identity function for the tuple form.
 *
 * @example
 * ```typescript
 * import { defineTypedRule } from 'oxlint-plugin-kit'
 *
 * const define = defineTypedRule<readonly []>()
 * const definition = { create: () => ({}) }
 * define(definition) === definition // true
 * ```
 */
export function defineTypedRule(rule?: object): object {
  return rule ?? ((definition: object) => definition)
}

/**
 * Defines a rule whose options and defaults are checked against its positional schema.
 * Supply a literal schema tuple and a default for each position. For references,
 * schema composition, or tuple-valued `items`, use `defineTypedRule` with an
 * explicit options tuple.
 *
 * @template Schema - The schema tuple that determines the resolved option types.
 * @template Messages - The message templates inferred from the rule metadata.
 * @param rule - The definition with a schema and defaults for its required options.
 * @returns The original rule with inferred options and message types.
 *
 * @example
 * ```typescript
 * import { defineTypedRuleFromSchema } from 'oxlint-plugin-kit'
 *
 * const rule = defineTypedRuleFromSchema({
 *   meta: {
 *     schema: [{ type: 'boolean' }],
 *     defaultOptions: [true],
 *     messages: { unexpectedDebugger: 'Unexpected debugger statement.' },
 *   },
 *   create(context) {
 *     const enabled = context.options[0] // boolean option, defaults to true
 *     return {
 *       DebuggerStatement(node) {
 *         if (enabled) {
 *           context.report({ node, messageId: 'unexpectedDebugger' })
 *         }
 *       },
 *     }
 *   },
 * })
 * ```
 */
export function defineTypedRuleFromSchema<
  const Schema extends RuleTupleSchema,
  const Messages extends Record<string, string> = Record<never, string>,
>(
  rule: {
    meta: Omit<RuleMeta, 'schema' | 'defaultOptions' | 'messages'> & {
      schema: Schema
        & (RuleSchemaOptions<NoInfer<Schema>> extends never ? never : unknown)
      messages?: Messages
    } & (readonly [] extends RuleSchemaOptions<NoInfer<Schema>>
        ? { defaultOptions?: readonly [] }
        : { defaultOptions: RuleDefaults<RuleSchemaOptions<NoInfer<Schema>>> })
  } & NoInfer<
    RuleLifecycle<RuleSchemaOptions<Schema>, MessageIdFor<Messages>, Messages>
  >,
): TypedRule<RuleSchemaOptions<Schema>, MessageIdFor<Messages>, Messages>

/**
 * Returns the schema-checked rule definition unchanged at runtime.
 *
 * @param rule - The definition validated by the public signature.
 * @returns The same object supplied by the caller.
 *
 * @example
 * ```typescript
 * import { defineTypedRuleFromSchema } from 'oxlint-plugin-kit'
 *
 * const rule = defineTypedRuleFromSchema({
 *   meta: { schema: [{ type: 'string' }], defaultOptions: ['warn'] },
 *   create(context) {
 *     const mode = context.options[0] // inferred as string
 *     return {}
 *   },
 * })
 * ```
 */
export function defineTypedRuleFromSchema(rule: object): object {
  return rule
}
