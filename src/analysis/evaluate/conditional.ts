import type { ESTree } from '@oxlint/plugins'
import type { StaticValue } from './types'

/**
 * Evaluates the test and only the branch selected by its truthiness.
 *
 * @param expression - The conditional expression whose test selects a branch.
 * @param evaluateOperand - Resolves the test and the selected branch.
 * @returns The selected branch's wrapped value, or `undefined` if the test or
 *   selected branch cannot be evaluated.
 *
 * @example
 * ```typescript
 * import { getStaticValue } from 'oxlint-plugin-kit'
 * import { getConditionalValue } from './conditional'
 *
 * // Inside a ConditionalExpression visitor for true ? 1 : unknownValue.
 * getConditionalValue(node, getStaticValue) // { value: 1 }
 * ```
 */
export function getConditionalValue(
  expression: ESTree.ConditionalExpression,
  evaluateOperand: (operand: ESTree.Expression) => StaticValue | undefined,
): StaticValue | undefined {
  const test = evaluateOperand(expression.test)

  if (!test) {
    return undefined
  }

  return evaluateOperand(
    test.value ? expression.consequent : expression.alternate,
  )
}
