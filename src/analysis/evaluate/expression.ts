import type { ESTree } from '@oxlint/plugins'
import { unwrapExpression } from '../ast/nodes'
import { getBinaryValue } from './binary'
import { getConditionalValue } from './conditional'
import {
  evaluateWithinLimits,
  MAX_EVALUATION_DEPTH,
  MAX_SCOPED_STRING_LENGTH,
} from './limits'
import { getLogicalValue } from './logical'
import { getTemplateValue } from './template'
import type { ScopedEvaluation, StaticValue } from './types'
import { getUnaryValue } from './unary'

/**
 * Evaluates primitive syntax with an optional identifier resolver.
 *
 * @param node - The expression to evaluate.
 * @param [evaluation] - The shared work budget and identifier resolver for scoped evaluation.
 * @param [depth] - The number of enclosing expression visits, starting at zero.
 * @returns The wrapped primitive, or `undefined` if evaluation cannot complete.
 *
 * @example
 * ```typescript
 * import { evaluate } from './expression'
 *
 * // Inside a BinaryExpression visitor for 1 + 2.
 * evaluate(node) // { value: 3 }
 * ```
 */
export function evaluate(
  node: ESTree.Expression,
  evaluation?: ScopedEvaluation,
  depth = 0,
): StaticValue | undefined {
  if (depth >= MAX_EVALUATION_DEPTH) {
    return undefined
  }

  return evaluation
    ? evaluateWithinLimits(node, evaluation, (expression, state) =>
        evaluateExpression(expression, depth, state),
      )
    : evaluateExpression(node, depth)
}

/**
 * Evaluates one node, charging children and const initializers at the next depth.
 *
 * @param node - The expression to unwrap and evaluate.
 * @param depth - The number of enclosing expression visits.
 * @param [evaluation] - The scoped state to pass through recursive calls.
 * @returns The wrapped primitive, or `undefined` for unknown or unsupported syntax.
 */
function evaluateExpression(
  node: ESTree.Expression,
  depth: number,
  evaluation?: ScopedEvaluation,
): StaticValue | undefined {
  const expression = unwrapExpression(node)
  const evaluateChild = (child: ESTree.Expression) =>
    evaluate(child, evaluation, depth + 1)

  switch (expression.type) {
    case 'Identifier':
      return evaluation?.resolveIdentifier(expression, evaluateChild)
    case 'Literal':
      return 'regex' in expression ? undefined : { value: expression.value }
    case 'TemplateLiteral':
      return getTemplateValue(
        expression,
        evaluateChild,
        evaluation ? MAX_SCOPED_STRING_LENGTH : undefined,
      )
    case 'UnaryExpression': {
      const result = evaluateChild(expression.argument)

      return result && getUnaryValue(expression.operator, result.value)
    }
    case 'BinaryExpression': {
      if (
        expression.operator === 'in' ||
        expression.operator === 'instanceof'
      ) {
        return undefined
      }

      const left = evaluateChild(expression.left)
      const right = evaluateChild(expression.right)

      return (
        left &&
        right &&
        getBinaryValue(expression.operator, left.value, right.value)
      )
    }
    case 'LogicalExpression':
      return getLogicalValue(expression, evaluateChild)
    case 'ConditionalExpression':
      return getConditionalValue(expression, evaluateChild)
    default:
      return undefined
  }
}
