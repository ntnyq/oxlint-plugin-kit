import type { ESTree } from '@oxlint/plugins'
import { unwrapExpression } from '../ast/nodes'
import { getBinaryValue } from './binary'
import { getConditionalValue } from './conditional'
import { evaluateWithinLimits, MAX_SCOPED_STRING_LENGTH } from './limits'
import { getLogicalValue } from './logical'
import { getTemplateValue } from './template'
import type { ScopedEvaluation, StaticValue } from './types'
import { getUnaryValue } from './unary'

/**
 * Evaluates primitive syntax with an optional identifier resolver.
 *
 * @param node - The expression to evaluate.
 * @param [evaluation] - The shared work budget and identifier resolver for scoped evaluation.
 * @returns The evaluated primitive, or `undefined` if evaluation cannot complete.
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
): StaticValue | undefined {
  return evaluation
    ? evaluateWithinLimits(node, evaluation, evaluateExpression)
    : evaluateExpression(node)
}

/**
 * Evaluates one node, keeping recursive calls inside the scoped work limit.
 *
 * @param node - The expression to unwrap and evaluate.
 * @param [evaluation] - The scoped state to pass through recursive calls.
 * @returns The evaluated primitive, or `undefined` for unknown or unsupported syntax.
 */
function evaluateExpression(
  node: ESTree.Expression,
  evaluation?: ScopedEvaluation,
): StaticValue | undefined {
  const expression = unwrapExpression(node)

  switch (expression.type) {
    case 'Identifier':
      return evaluation?.resolveIdentifier(expression)
    case 'Literal':
      return 'regex' in expression ? undefined : { value: expression.value }
    case 'TemplateLiteral':
      return getTemplateValue(
        expression,
        substitution => evaluate(substitution, evaluation),
        evaluation ? MAX_SCOPED_STRING_LENGTH : undefined,
      )
    case 'UnaryExpression': {
      const result = evaluate(expression.argument, evaluation)

      return result && getUnaryValue(expression.operator, result.value)
    }
    case 'BinaryExpression': {
      if (
        expression.operator === 'in' ||
        expression.operator === 'instanceof'
      ) {
        return undefined
      }

      const left = evaluate(expression.left, evaluation)
      const right = evaluate(expression.right, evaluation)

      return (
        left &&
        right &&
        getBinaryValue(expression.operator, left.value, right.value)
      )
    }
    case 'LogicalExpression':
      return getLogicalValue(expression, operand =>
        evaluate(operand, evaluation),
      )
    case 'ConditionalExpression':
      return getConditionalValue(expression, operand =>
        evaluate(operand, evaluation),
      )
    default:
      return undefined
  }
}
