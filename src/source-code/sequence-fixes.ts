import type { ESTree, PunctuatorToken, SourceCode, Span } from '@oxlint/plugins'
import { isExpressionWrapper, unwrapExpression } from '../analysis/ast/nodes'
import { canContinueExpression, isPunctuator } from './tokens'

/**
 * A comma expression produces a value. Removing the comma may expose a
 * reference instead, changing the receiver, direct eval, delete or typeof.
 *
 * @param sequence - The comma expression whose parent consumes the value.
 * @param remaining - The expression that would be left after removal.
 * @returns Whether the parent could use the remaining expression as a reference.
 */
function wouldExposeReference(
  sequence: ESTree.SequenceExpression,
  remaining: ESTree.Expression,
): boolean {
  const value = unwrapExpression(remaining)

  if (
    value.type !== 'Identifier' &&
    value.type !== 'MemberExpression' &&
    value.type !== 'ChainExpression'
  ) {
    return false
  }

  let expression: ESTree.Expression = sequence

  while (isExpressionWrapper(expression.parent)) {
    expression = expression.parent
  }

  const parent = expression.parent

  return (
    (parent.type === 'CallExpression' && parent.callee === expression) ||
    (parent.type === 'TaggedTemplateExpression' && parent.tag === expression) ||
    (parent.type === 'UnaryExpression' &&
      (parent.operator === 'delete' || parent.operator === 'typeof'))
  )
}

/**
 * Checks whether removing an expression changes the surrounding syntax or
 * how the remaining expression is evaluated.
 *
 * @param sourceCode - Token access for the current file.
 * @param sequence - The comma expression being edited.
 * @param index - Zero-based index of the item in `sequence.expressions`.
 * @param span - The complete item including its grouping parentheses.
 * @param [comma] - The following comma, if present.
 * @returns Whether the edit should be skipped.
 *
 * @example
 * ```typescript
 * import { isUnsafeSequenceRemoval } from './sequence-fixes'
 *
 * // Inside a SequenceExpression visitor for delete (obj.key, target).
 * const target = node.expressions[1]
 * if (target) {
 *   // The shorter expression would delete obj.key.
 *   isUnsafeSequenceRemoval(context.sourceCode, node, 1, target) // true
 * }
 * ```
 */
export function isUnsafeSequenceRemoval(
  sourceCode: Pick<SourceCode, 'getTokenBefore' | 'getTokenAfter'>,
  sequence: ESTree.SequenceExpression,
  index: number,
  span: Span,
  comma?: PunctuatorToken,
): boolean {
  const statement = sequence.parent
  const ungroupedStatement =
    statement.type === 'ExpressionStatement' &&
    statement.range[0] === sequence.range[0]

  if (sequence.expressions.length === 2) {
    const remaining = sequence.expressions[1 - index]

    // A lone string at the start of a statement can become a directive.
    if (
      remaining &&
      (wouldExposeReference(sequence, remaining) ||
        (ungroupedStatement &&
          remaining.type === 'Literal' &&
          typeof remaining.value === 'string'))
    ) {
      return true
    }
  }

  if (index !== 0 || !comma) {
    return false
  }

  const next = sourceCode.getTokenAfter(comma)

  if (!next) {
    return true
  }

  if (
    statement.type === 'ReturnStatement' ||
    statement.type === 'ThrowStatement'
  ) {
    // Only line breaks outside the removed span survive the edit.
    return (
      !isPunctuator(sourceCode.getTokenBefore(sequence), '(') &&
      next.loc.start.line !== span.loc.end.line
    )
  }

  if (statement.type === 'ForStatement' && statement.init === sequence) {
    // An ungrouped `let[...]` can turn the initializer into a declaration.
    return (
      next.value === 'let' &&
      isPunctuator(sourceCode.getTokenAfter(sequence), ';')
    )
  }

  if (!ungroupedStatement) {
    return false
  }

  // These tokens can start a block or declaration at a statement boundary.
  if (['{', 'function', 'class', 'async', 'let'].includes(next.value)) {
    return true
  }

  // The new first expression could continue the preceding statement.
  const before = sourceCode.getTokenBefore(statement)

  return (
    !!before &&
    !isPunctuator(before, ';') &&
    !isPunctuator(before, '{') &&
    canContinueExpression(next)
  )
}
