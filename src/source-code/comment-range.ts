import type { Comment, ESTree, Range, SourceCode, Span } from '@oxlint/plugins'
import { getParenthesizedSpan } from './queries'
import { isComment, TS_SUPPRESSION } from './tokens'

/**
 * Controls which adjacent comments and grouping parentheses belong to a node.
 */
export interface NodeRangeWithCommentsOptions {
  /**
   * Include grouping parentheses up to the first pair containing a boundary comment.
   * @default false
   */
  includeParentheses?: boolean
  /**
   * Include contiguous leading comments.
   * @default true
   */
  includeLeadingComments?: boolean
  /**
   * Include comments starting on the same line as the end of the node.
   * @default false
   */
  includeTrailingComments?: boolean
  /**
   * Stop before a comment such as a section marker, leaving it outside the range.
   * Called at most once per candidate comment in each range query.
   */
  isBoundary?: (comment: Comment) => boolean
}

/**
 * Recognizes file configuration in a block comment. A rule setting needs a
 * key and colon so ordinary notes about ESLint or Oxlint can move with a node.
 *
 * @param value - The block comment text without delimiters.
 * @returns Whether the comment declares names, environments or rule settings.
 */
function isLintConfig(value: string): boolean {
  return (
    /^\s*(?:globals?|exported|(?:eslint|oxlint)-env)\s+\S/u.test(value)
    || /^\s*(?:eslint|oxlint)\s+[^\s:]+\s*:/u.test(value)
  )
}

/**
 * Keeps file headers and suppression directives in place when moving a node.
 *
 * @param comment - The next candidate for range expansion.
 * @returns Whether expansion should stop before this comment.
 */
function isFixedComment(comment: Comment): boolean {
  return (
    comment.type === 'Shebang'
    || TS_SUPPRESSION.test(comment.value)
    || /^\s*(?:!|(?:eslint|oxlint)-(?:disable|enable)\b)/u.test(comment.value)
    || (comment.type === 'Block' && isLintConfig(comment.value))
    || /^\s*\/?\s*@ts-(?:check|nocheck)\b/iu.test(comment.value)
    || /^\/\s*<(?:reference|amd-module|amd-dependency)\b/iu.test(comment.value)
    || /^[\t *]*@(?:file|fileoverview|license|copyright|preserve)\b/imu.test(
      comment.value,
    )
  )
}

/**
 * Extends a node's range over adjacent comments without crossing blank lines,
 * file notices, suppression directives or caller-defined boundaries.
 *
 * @param sourceCode - Token access for the current file.
 * @param node - The node whose range to expand.
 * @param options - Comment and parenthesis selection.
 * @returns A half-open source range excluding surrounding whitespace.
 *
 * @example
 * ```typescript
 * import { getNodeRangeWithComments } from 'oxlint-plugin-kit'
 *
 * // Inside a Property visitor with a line comment above key: value.
 * const range = getNodeRangeWithComments(context.sourceCode, node)
 * context.sourceCode.text.slice(...range) // Includes the note and key: value.
 * ```
 */
export function getNodeRangeWithComments(
  sourceCode: Pick<SourceCode, 'getTokenBefore' | 'getTokenAfter'>,
  node: ESTree.Node,
  options: NodeRangeWithCommentsOptions = {},
): Range {
  const lookup = { includeComments: true } as const

  // A rejected pair can expose the same comments again during collection.
  const boundaries =
    options.includeParentheses && options.isBoundary
      ? new Map<number, boolean>()
      : undefined

  function isBoundary(comment: Comment): boolean {
    const start = comment.range[0]
    const cached = boundaries?.get(start)

    if (cached !== undefined) {
      return cached
    }

    const result =
      isFixedComment(comment) || options.isBoundary?.(comment) === true

    boundaries?.set(start, result)

    return result
  }

  // Only comments between this span and the next pair of parentheses are new.
  function canExpand(inner: Span): boolean {
    for (const method of ['getTokenBefore', 'getTokenAfter'] as const) {
      let token = sourceCode[method](inner, lookup)

      while (isComment(token)) {
        if (isBoundary(token)) {
          return false
        }

        token = sourceCode[method](token, lookup)
      }
    }

    return true
  }

  const span = options.includeParentheses
    ? getParenthesizedSpan(sourceCode, node, canExpand)
    : node
  let first: Span = span
  let last: Span = span

  if (options.includeLeadingComments !== false) {
    let comment = sourceCode.getTokenBefore(first, lookup)
    const previous = isComment(comment) ? sourceCode.getTokenBefore(span) : null

    while (
      isComment(comment)
      && first.loc.start.line - comment.loc.end.line <= 1
    ) {
      if (isBoundary(comment)) {
        break
      }

      // A comment following code on the previous line belongs to that code.
      if (
        comment.loc.start.line < span.loc.start.line
        && previous?.loc.end.line === comment.loc.start.line
      ) {
        break
      }

      first = comment
      comment = sourceCode.getTokenBefore(first, lookup)
    }
  }

  if (options.includeTrailingComments) {
    let comment = sourceCode.getTokenAfter(last, lookup)

    while (isComment(comment) && comment.loc.start.line === span.loc.end.line) {
      if (isBoundary(comment)) {
        break
      }

      last = comment
      comment = sourceCode.getTokenAfter(last, lookup)
    }
  }

  return [first.range[0], last.range[1]]
}
