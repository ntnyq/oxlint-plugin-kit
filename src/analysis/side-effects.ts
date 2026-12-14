import type { ESTree } from '@oxlint/plugins'
import { unwrapExpression } from './ast/nodes'
import { evaluate } from './evaluate/expression'
import { MAX_EVALUATION_DEPTH } from './evaluate/limits'

/**
 * Checks whether evaluating an expression might produce an effect or throw.
 *
 * @param node - The AST expression to inspect.
 * @returns `false` when evaluation is known to be safe, or `true` when it
 *   may have an effect, throw, or cannot be classified within the depth limit.
 *
 * @example
 * ```typescript
 * import { hasSideEffect } from 'oxlint-plugin-kit'
 *
 * // Inside an ExpressionStatement visitor.
 * if (!hasSideEffect(node.expression)) {
 *   context.report({ node, message: 'This expression has no side effects.' })
 * }
 * ```
 */
export function hasSideEffect(node: ESTree.Expression): boolean {
  return checkSideEffects(node, 0)
}

/**
 * Counts array and object nesting toward the same depth limit as primitive evaluation.
 *
 * @param node - The expression to inspect for possible effects.
 * @param depth - The number of enclosing array and object literals.
 * @returns `true` for a possible effect or exception, including when the
 *   depth limit prevents further analysis.
 */
function checkSideEffects(node: ESTree.Expression, depth: number): boolean {
  if (depth >= MAX_EVALUATION_DEPTH) {
    return true
  }

  const expression = unwrapExpression(node)

  switch (expression.type) {
    case 'Literal':
    case 'ArrowFunctionExpression':
    case 'FunctionExpression':
      return false
    case 'ArrayExpression':
      return expression.elements.some(
        element =>
          element !== null &&
          (element.type === 'SpreadElement' ||
            checkSideEffects(element, depth + 1)),
      )
    case 'ObjectExpression':
      // Converting a computed key to a property name can invoke user code.
      return expression.properties.some(
        property =>
          property.type === 'SpreadElement' ||
          (property.computed &&
            (property.key.type === 'PrivateIdentifier' ||
              evaluate(property.key, undefined, depth + 1) === undefined)) ||
          checkSideEffects(property.value, depth + 1),
      )
    default:
      return evaluate(expression, undefined, depth) === undefined
  }
}
