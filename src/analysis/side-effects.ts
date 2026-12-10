import type { ESTree } from '@oxlint/plugins'
import { unwrapExpression } from './ast/nodes'
import { getStaticValue } from './evaluate/static-value'

/**
 * Checks whether evaluating an expression might produce an effect or throw.
 *
 * @param node - The AST expression to inspect.
 * @returns `false` when evaluation is known to be safe, or `true` when it
 *   may have an effect, throw, or cannot be classified.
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
          (element.type === 'SpreadElement' || hasSideEffect(element)),
      )
    case 'ObjectExpression':
      return expression.properties.some(
        property =>
          property.type === 'SpreadElement' ||
          (property.computed &&
            (property.key.type === 'PrivateIdentifier' ||
              getStaticValue(property.key) === undefined)) ||
          hasSideEffect(property.value),
      )
    default:
      return getStaticValue(expression) === undefined
  }
}
