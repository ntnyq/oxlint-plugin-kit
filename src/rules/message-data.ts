import type { Diagnostic } from '@oxlint/plugins'

/**
 * Whitespace allowed around a placeholder name by JavaScript's `trim`.
 */
type Whitespace =
  | ' '
  | '\t'
  | '\n'
  | '\r'
  | '\v'
  | '\f'
  | '\u00a0'
  | '\u1680'
  | '\u2000'
  | '\u2001'
  | '\u2002'
  | '\u2003'
  | '\u2004'
  | '\u2005'
  | '\u2006'
  | '\u2007'
  | '\u2008'
  | '\u2009'
  | '\u200a'
  | '\u2028'
  | '\u2029'
  | '\u202f'
  | '\u205f'
  | '\u3000'
  | '\ufeff'

/**
 * Removes whitespace from both ends of a placeholder name.
 *
 * @template Text - The text between the opening and closing double braces.
 */
type Trim<Text extends string> = Text extends `${Whitespace}${infer Rest}`
  ? Trim<Rest>
  : Text extends `${infer Rest}${Whitespace}`
    ? Trim<Rest>
    : Text

/**
 * Extracts names matched by Oxlint's `{{...}}` interpolation.
 * If a name contains a brace, scanning resumes at the second opening brace
 * so a valid placeholder inside malformed text can still match.
 *
 * @template Text - The remaining message text to scan.
 * @template Names - The placeholder names collected so far.
 */
type PlaceholderNames<
  Text extends string,
  Names extends string = never,
> = Text extends `${string}{{${infer Body}`
  ? Body extends `${infer Name}}}${infer Rest}`
    ? Name extends `${string}${'{' | '}'}${string}`
      ? PlaceholderNames<`{${Body}`, Names>
      : PlaceholderNames<
          Rest,
          | Names
          | (Name extends '' ? never : string extends Name ? never : Trim<Name>)
        >
    : Names
  : Names

/**
 * Converts numeric message keys to strings and excludes symbol keys.
 *
 * @template Messages - The rule's message map, which may have widened keys.
 */
export type MessageIdFor<Messages> =
  `${Extract<keyof Messages, string | number>}`

/**
 * Maps each stringified message ID to the placeholder names in its template.
 *
 * @template Messages - Literal templates from the rule's `meta.messages`.
 */
type PlaceholdersById<Messages extends Record<string, string>> = {
  [
    Id in keyof Messages as Id extends string | number ? `${Id}` : never
  ]: PlaceholderNames<Messages[Id]>
}

/**
 * Message-specific interpolation values, excluding `undefined` because
 * Oxlint leaves the placeholder in the rendered message for that value.
 *
 * @template Names - The union of keys required in the diagnostic's `data`.
 */
type PlaceholderData<Names extends string> = Record<
  Names,
  Exclude<NonNullable<Diagnostic['data']>[string], undefined>
>

/**
 * Requires the placeholders of every possible ID when reporting with a union.
 *
 * @template Messages - The message templates declared by the rule.
 * @template Id - The possible IDs selected by the diagnostic.
 * @template RequireData - Whether a known placeholder makes the data field required.
 */
export type MessageDataFor<
  Messages extends Record<string, string>,
  Id extends string,
  RequireData extends boolean,
> = PlaceholdersById<Messages>[Id &
  keyof PlaceholdersById<Messages>] extends infer Names extends string
  ? [Names] extends [never]
    ? unknown
    : RequireData extends true
      ? { data: PlaceholderData<Names> }
      : { data?: PlaceholderData<Names> }
  : never

/**
 * Narrows data when the selected message ID has known placeholders. Tester
 * assertions can omit data to check the ID without checking rendered text.
 *
 * @template Descriptor - The diagnostic, suggestion, or test assertion to refine.
 * @template Messages - The message templates declared by the rule.
 * @template RequireData - Whether interpolation data must be supplied for known placeholders.
 */
export type WithMessageData<
  Descriptor,
  Messages extends Record<string, string>,
  RequireData extends boolean,
> = [PlaceholdersById<Messages>[keyof PlaceholdersById<Messages>]] extends [
  never,
]
  ? Descriptor
  : Descriptor &
      (
        | { messageId?: null | undefined }
        | ({ messageId: MessageIdFor<Messages> } & MessageDataFor<
            Messages,
            MessageIdFor<Messages>,
            RequireData
          >)
        | {
            [Id in MessageIdFor<Messages>]: { messageId: Id } & MessageDataFor<
              Messages,
              Id,
              RequireData
            >
          }[MessageIdFor<Messages>]
      )
