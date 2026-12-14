import type {
  ESTree,
  Fix,
  Fixer,
  PunctuatorToken,
  SourceCode,
  Span,
  Token,
} from '@oxlint/plugins'
import { getParenthesizedSpan } from './queries'
import { isUnsafeSequenceRemoval } from './sequence-fixes'
import { canContinueExpression, getTokenSpan, isPunctuator } from './tokens'

/**
 * The source code operations needed to check separators and preserve comments.
 */
export type FixSourceCode = Pick<
  SourceCode,
  'getTokenBefore' | 'getTokenAfter' | 'getCommentsInside'
>

/**
 * Token kinds that can merge into an identifier or number without whitespace.
 */
const wordTokens = new Set<Token['type']>([
  'Identifier',
  'Keyword',
  'Boolean',
  'Null',
  'Numeric',
])

/**
 * Keeps adjacent words separate when a contiguous deletion leaves no whitespace.
 *
 * @param fixer - The Oxlint fixer that creates the edit.
 * @param sourceCode - Token access for checking both boundaries of the span.
 * @param span - The item and any contiguous separator to remove.
 * @returns A deletion or a replacement with one space if tokens could merge.
 */
function removeSpan(fixer: Fixer, sourceCode: FixSourceCode, span: Span): Fix {
  const before = sourceCode.getTokenBefore(span)
  const after = sourceCode.getTokenAfter(span)

  return before?.range[1] === span.range[0] &&
    after?.range[0] === span.range[1] &&
    wordTokens.has(before.type) &&
    wordTokens.has(after.type)
    ? fixer.replaceText(span, ' ')
    : fixer.remove(span)
}

/**
 * Builds a removal fix for an item's complete syntax span and an optional
 * adjacent separator. Comments between the two spans are preserved.
 * A contiguous deletion may leave a space to keep adjacent tokens separate.
 *
 * @param fixer - The Oxlint fixer supplied to the report's fix callback.
 * @param sourceCode - The current file's Oxlint source code with token and comment access.
 * @param item - The source span covering the complete item to remove.
 * @param [separator] - An adjacent punctuation token to remove with the item.
 * @returns The removals in source order, or `undefined` if the item contains a
 *   comment or the supplied separator is not adjacent.
 *
 * @example
 * ```typescript
 * import { isPunctuator, removeSeparatedItem } from 'oxlint-plugin-kit'
 *
 * // Inside a fix callback for send(payload,debug), where item is debug.
 * const separator = sourceCode.getTokenBefore(item)
 * const fixes = isPunctuator(separator, ',')
 *   ? removeSeparatedItem(fixer, sourceCode, item, separator)
 *   : undefined
 * // Applying the fixes produces send(payload).
 * ```
 */
export function removeSeparatedItem(
  fixer: Fixer,
  sourceCode: FixSourceCode,
  item: Span,
  separator?: PunctuatorToken,
): Fix[] | undefined {
  if (sourceCode.getCommentsInside(item).length > 0) {
    return undefined
  }

  if (!separator) {
    return [removeSpan(fixer, sourceCode, item)]
  }

  const separatorStart = separator.range[0]
  const adjacent =
    separator.range[1] <= item.range[0]
      ? sourceCode.getTokenBefore(item)
      : sourceCode.getTokenAfter(item)

  if (
    adjacent?.range[0] !== separatorStart ||
    adjacent.range[1] !== separator.range[1]
  ) {
    return undefined
  }

  const [first, last] =
    separatorStart < item.range[0] ? [separator, item] : [item, separator]

  return first.range[1] === last.range[0]
    ? [removeSpan(fixer, sourceCode, getTokenSpan(first, last))]
    : [fixer.remove(first), fixer.remove(last)]
}

/**
 * Checks for list syntax that requires a remaining item after removal.
 *
 * @param item - The item whose parent syntax determines whether the list may be empty.
 * @returns Whether the item belongs to a checked syntax form that requires at least one item.
 */
function requiresListItem(item: ESTree.Node): boolean {
  const parent = item.parent

  if (
    item.type === 'VariableDeclarator' ||
    item.type === 'TSClassImplements' ||
    item.type === 'TSInterfaceHeritage' ||
    parent?.type === 'SequenceExpression' ||
    parent?.type === 'TSTypeParameterDeclaration' ||
    parent?.type === 'TSTypeParameterInstantiation' ||
    parent?.type === 'TSIndexSignature'
  ) {
    return true
  }

  if (parent?.type === 'TSMethodSignature') {
    return parent.kind === 'set'
  }

  if (
    parent?.type === 'FunctionExpression' ||
    parent?.type === 'TSEmptyBodyFunctionExpression'
  ) {
    const method = parent.parent

    return (
      (method?.type === 'Property' ||
        method?.type === 'MethodDefinition' ||
        method?.type === 'TSAbstractMethodDefinition') &&
      method.kind === 'set'
    )
  }

  return false
}

/**
 * Removes an item from an ordered list together with an adjacent comma when
 * needed. Array holes and comments outside the item's span are preserved.
 * Empty insertions can defer overlapping fixes to a later pass.
 *
 * @param fixer - The Oxlint fixer supplied to the report's fix callback.
 * @param sourceCode - The current file's source code with token and comment access.
 * @param item - The node to remove, as it appears in `siblings`.
 * @param siblings - The complete list from the parent in source order. Keep
 *   null entries for array holes.
 * @returns The edits in source order, or `undefined` if the item is absent,
 *   the syntax requires an item, or a safe adjacent edit cannot be identified.
 *
 * @example
 * ```typescript
 * import { removeCommaSeparatedItem } from 'oxlint-plugin-kit'
 *
 * // Inside a CallExpression visitor for send(payload, debug).
 * // Set meta.fixable to 'code' on the rule.
 * const debug = node.arguments[1]
 * if (debug) {
 *   context.report({
 *     node: debug,
 *     message: 'Remove the debug argument.',
 *     fix: fixer => removeCommaSeparatedItem(
 *       fixer, context.sourceCode, debug, node.arguments,
 *     ),
 *   })
 * }
 * // The fixed source is send(payload ). The original space is preserved.
 * ```
 */
export function removeCommaSeparatedItem(
  fixer: Fixer,
  sourceCode: FixSourceCode,
  item: ESTree.Node,
  siblings: readonly (ESTree.Node | null)[],
): Fix[] | undefined {
  const index = siblings.indexOf(item)
  const required = requiresListItem(item)

  if (index === -1 || (siblings.length === 1 && required)) {
    return undefined
  }

  const next = siblings[index + 1]
  const span = getParenthesizedSpan(sourceCode, item)
  const after = sourceCode.getTokenAfter(span)
  const comma = isPunctuator(after, ',') ? after : undefined
  const parent = item.parent

  // A line break between `using` and its first binding ends the declaration.
  if (
    index === 0 &&
    parent?.type === 'VariableDeclaration' &&
    (parent.kind === 'using' || parent.kind === 'await using') &&
    next?.loc.start.line !== span.loc.end.line
  ) {
    return undefined
  }

  // Removing the final item can make the next statement continue the
  // preceding initializer or expression across a line break.
  if (
    next === undefined &&
    (parent?.type === 'VariableDeclaration' ||
      parent?.type === 'SequenceExpression') &&
    canContinueExpression(after)
  ) {
    return undefined
  }

  if (
    parent?.type === 'SequenceExpression' &&
    isUnsafeSequenceRemoval(sourceCode, parent, index, span, comma)
  ) {
    return undefined
  }

  /**
   * Extends the removal's fix range when concurrent edits could invalidate it.
   *
   * @param [separator] - The comma selected for removal with the item.
   * @returns The ordered edits, or `undefined` if the removal cannot be applied.
   */
  function remove(separator?: PunctuatorToken): Fix[] | undefined {
    const fixes = removeSeparatedItem(fixer, sourceCode, span, separator)
    const first = siblings[0]

    // Recheck lists that cannot be empty after each edit. This also keeps
    // simultaneous deletions from leaving a bare type parameter in TSX.
    if (fixes && required && index > 0 && first) {
      fixes.unshift(fixer.insertTextBefore(first, ''))
    }

    // Nested edits can change whether the remaining expression is a reference.
    if (fixes && parent?.type === 'SequenceExpression' && next) {
      fixes.push(fixer.insertTextAfter(parent, ''))
    }

    return fixes
  }

  if (
    siblings.length === 2 &&
    parent?.type === 'TSTypeParameterDeclaration' &&
    parent.parent.type === 'ArrowFunctionExpression'
  ) {
    const remaining = parent.params[1 - index]

    if (remaining && !remaining.constraint && !remaining.default) {
      // A single bare type parameter needs a trailing comma in TSX.
      if (index === 1) {
        return remove(comma)
      }

      if (!isPunctuator(sourceCode.getTokenAfter(remaining), ',')) {
        return undefined
      }
    }
  }

  if (comma && (!next || comma.range[1] <= next.range[0])) {
    return remove(comma)
  }

  if (next !== undefined) {
    return undefined
  }

  const previous = siblings[index - 1]
  const before = sourceCode.getTokenBefore(span)

  if (
    item.type === 'ImportSpecifier' &&
    previous?.type === 'ImportDefaultSpecifier' &&
    isPunctuator(before, '{') &&
    isPunctuator(after, '}')
  ) {
    return remove()
  }

  if (previous) {
    return isPunctuator(before, ',') && previous.range[1] <= before.range[0]
      ? remove(before)
      : undefined
  }

  if (previous === undefined) {
    if (
      item.type === 'ImportDefaultSpecifier' ||
      item.type === 'ImportNamespaceSpecifier' ||
      (parent?.type === 'ArrowFunctionExpression' &&
        parent.params[0] === item &&
        (!isPunctuator(before, '(') || before.range[0] < parent.range[0]))
    ) {
      return undefined
    }
  }

  return remove()
}
