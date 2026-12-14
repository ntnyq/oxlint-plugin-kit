import type { ESTree } from '@oxlint/plugins'
import type { StaticValue } from './types'

/**
 * Evaluates a logical expression, consulting the right operand only when needed.
 *
 * @param expression - The expression with an `&&`, `||`, or `??` operator.
 * @param evaluateOperand - Resolves each operand that needs to be evaluated.
 * @returns The selected operand's wrapped value, or `undefined` if a required
 *   operand cannot be evaluated.
 *
 * @example
 * ```typescript
 * import { getStaticValue } from 'oxlint-plugin-kit'
 * import { getLogicalValue } from './logical'
 *
 * // Inside a LogicalExpression visitor for false && unknownValue.
 * getLogicalValue(node, getStaticValue) // { value: false }
 * ```
 */
export function getLogicalValue(
  expression: ESTree.LogicalExpression,
  evaluateOperand: (operand: ESTree.Expression) => StaticValue | undefined,
): StaticValue | undefined {
  const left = evaluateOperand(expression.left)

  if (!left) {
    return undefined
  }

  switch (expression.operator) {
    case '&&':
      return left.value ? evaluateOperand(expression.right) : left
    case '||':
      return left.value ? left : evaluateOperand(expression.right)
    case '??':
      return left.value == null ? evaluateOperand(expression.right) : left
  }
}
