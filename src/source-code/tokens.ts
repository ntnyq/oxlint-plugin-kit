import type { Comment, PunctuatorToken, Span, Token } from '@oxlint/plugins'
import type { SingleStringLiteral } from '../shared/types'

/**
 * Matches TypeScript suppression directives at the start of a comment line.
 * TypeScript recognizes these prefixes even without a trailing word boundary.
 */
export const TS_SUPPRESSION = /^[\t */]*@ts-(?:expect-error|ignore)/mu

/**
 * An Oxlint token or comment, including absent results from token lookups.
 */
type SourceToken = Token | Comment | null | undefined

/**
 * Checks whether a token can continue the previous expression across a line
 * break when an intervening statement or expression is removed.
 *
 * @param token - The first token following the removed source.
 * @returns Whether the token can prevent automatic semicolon insertion.
 *
 * @example
 * ```typescript
 * import { canContinueExpression } from './tokens'
 *
 * // Inside an ImportDeclaration visitor with [0].map(run) on the next line.
 * const next = context.sourceCode.getTokenAfter(node)
 * canContinueExpression(next) // true for the opening bracket
 * ```
 */
export function canContinueExpression(
  token: Token | null | undefined,
): boolean {
  return (
    (token?.type === 'Template' && token.value.startsWith('`'))
    || token?.type === 'RegularExpression'
    || (isPunctuator(token)
      && ['(', '[', '+', '-', '<', '/'].includes(token.value))
  )
}

/**
 * Checks for a punctuation token with the given text and narrows its value.
 *
 * @template Value - The punctuation text to match.
 * @param token - The source token or comment to check, which may be absent.
 * @param value - The exact text required for a match.
 * @returns Whether the token is a punctuator with that text.
 *
 * @example
 * ```typescript
 * import { isPunctuator } from 'oxlint-plugin-kit'
 *
 * // Inside an ArrowFunctionExpression visitor for value => value.
 * const arrow = context.sourceCode.getTokenBefore(node.body, token =>
 *   isPunctuator(token, '=>'),
 * )
 * arrow?.value // '=>'
 * ```
 */
export function isPunctuator<Value extends string>(
  token: SourceToken,
  value: Value & SingleStringLiteral<Value>,
): token is PunctuatorToken & { value: Value }

/**
 * Checks for a punctuation token of any value.
 *
 * @param token - The source token or comment to check, which may be absent.
 * @param [value] - Omit the expected text to match any punctuator.
 * @returns Whether the token is a punctuator.
 *
 * @example
 * ```typescript
 * import { isPunctuator } from 'oxlint-plugin-kit'
 *
 * // Inside a CallExpression visitor for fn(value).
 * const punctuation = context.sourceCode.getTokens(node)
 *   .filter(token => isPunctuator(token))
 * punctuation.map(token => token.value) // ['(', ')']
 * ```
 */
export function isPunctuator(
  token: SourceToken,
  value?: undefined,
): token is PunctuatorToken

/**
 * Compares a token with a dynamically selected punctuation value.
 *
 * @param token - The source token or comment to check, which may be absent.
 * @param value - The expected text, or `undefined` to match any punctuator.
 * @returns Whether the token is a punctuator and matches the text when supplied.
 *
 * @example
 * ```typescript
 * import { isPunctuator } from 'oxlint-plugin-kit'
 *
 * // Inside an ExpressionStatement visitor for `value;`.
 * const last = context.sourceCode.getLastToken(node)
 * const endsWith = (delimiter?: string) => isPunctuator(last, delimiter)
 * endsWith(';') // true
 * endsWith(',') // false
 * ```
 */
export function isPunctuator(
  token: SourceToken,
  value: string | undefined,
): boolean

/**
 * Matches the token's kind and, when supplied, its punctuation text.
 *
 * @param token - The candidate token or comment.
 * @param [value] - The optional punctuation text to match.
 * @returns Whether the candidate satisfies both checks.
 *
 * @example
 * ```typescript
 * import { isPunctuator } from 'oxlint-plugin-kit'
 *
 * // Inside an ArrayExpression visitor for [first, second].
 * const last = context.sourceCode.getLastToken(node)
 * isPunctuator(last, ']') // true
 * isPunctuator(last, ')') // false
 * ```
 */
export function isPunctuator(token: SourceToken, value?: string): boolean {
  return (
    token?.type === 'Punctuator'
    && (value === undefined || token.value === value)
  )
}

/**
 * Checks for a line, block, or shebang comment.
 *
 * @param token - The source token or comment to check, which may be absent.
 * @returns Whether the candidate is an Oxlint comment.
 *
 * @example
 * ```typescript
 * import { isComment } from 'oxlint-plugin-kit'
 *
 * // Inside a Program visitor for a file starting with // note.
 * const comments = context.sourceCode.tokensAndComments.filter(isComment)
 * comments[0]?.type // 'Line'
 * ```
 */
export function isComment(token: SourceToken): token is Comment {
  return (
    token?.type === 'Line'
    || token?.type === 'Block'
    || token?.type === 'Shebang'
  )
}

/**
 * Gets the span from the start of one token to the end of another.
 *
 * @param first - The token or span that supplies the start offset and location.
 * @param last - The token or span that supplies the end offset and location.
 * @returns The combined range and location, including any text between the endpoints.
 *
 * @example
 * ```typescript
 * import { getTokenSpan } from './tokens'
 *
 * // Given the parentheses around (value) as the first and last tokens.
 * const [start, end] = getTokenSpan(first, last).range
 * context.sourceCode.text.slice(start, end) // '(value)'
 * ```
 */
export function getTokenSpan(first: Span, last: Span): Span {
  return {
    start: first.range[0],
    end: last.range[1],
    range: [first.range[0], last.range[1]],
    loc: { start: first.loc.start, end: last.loc.end },
  }
}
