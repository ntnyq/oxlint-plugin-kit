import type {
  ESTree,
  Fix,
  Fixer,
  PunctuatorToken,
  SourceCode,
  Span,
} from '@oxlint/plugins'
import { getParenthesizedSpan } from './queries'
import { isPunctuator } from './tokens'

/**
 * The source code operations needed to check separators and preserve comments.
 */
export type FixSourceCode = Pick<
  SourceCode,
  'getTokenBefore' | 'getTokenAfter' | 'getCommentsInside'
>

/**
 * Builds a removal fix for an item's complete syntax span and an optional
 * adjacent separator. Comments between the two spans are preserved.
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
    return [fixer.remove(item)]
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

  const itemFix = fixer.remove(item)
  const separatorFix = fixer.remove(separator)

  return separatorStart < item.range[0]
    ? [separatorFix, itemFix]
    : [itemFix, separatorFix]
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
 *
 * @param fixer - The Oxlint fixer supplied to the report's fix callback.
 * @param sourceCode - The current file's source code with token and comment access.
 * @param item - The AST node covering the complete item to remove.
 * @param siblings - The complete list from the parent in source order. Keep
 *   null entries for array holes.
 * @returns The removals in source order, or `undefined` if the item is absent,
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

  if (index === -1 || (siblings.length === 1 && requiresListItem(item))) {
    return undefined
  }

  const next = siblings[index + 1]
  const span = getParenthesizedSpan(sourceCode, item)
  const after = sourceCode.getTokenAfter(span)
  const parent = item.parent

  if (
    siblings.length === 2 &&
    parent?.type === 'TSTypeParameterDeclaration' &&
    parent.parent.type === 'ArrowFunctionExpression'
  ) {
    const remaining = parent.params[1 - index]

    if (remaining && !remaining.constraint && !remaining.default) {
      // A single bare type parameter needs a trailing comma in TSX.
      if (index === 1) {
        return removeSeparatedItem(
          fixer,
          sourceCode,
          span,
          isPunctuator(after, ',') ? after : undefined,
        )
      }

      if (!isPunctuator(sourceCode.getTokenAfter(remaining), ',')) {
        return undefined
      }
    }
  }

  if (isPunctuator(after, ',') && (!next || after.range[1] <= next.range[0])) {
    return removeSeparatedItem(fixer, sourceCode, span, after)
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
    return removeSeparatedItem(fixer, sourceCode, span)
  }

  if (previous) {
    return isPunctuator(before, ',') && previous.range[1] <= before.range[0]
      ? removeSeparatedItem(fixer, sourceCode, span, before)
      : undefined
  }

  if (previous === undefined) {
    if (
      item.type === 'ImportDefaultSpecifier' ||
      item.type === 'ImportNamespaceSpecifier' ||
      (parent?.type === 'ArrowFunctionExpression' &&
        parent.params[0] === item &&
        !isPunctuator(before, '('))
    ) {
      return undefined
    }
  }

  return removeSeparatedItem(fixer, sourceCode, span)
}
