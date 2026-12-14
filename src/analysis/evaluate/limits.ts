import type { ESTree } from '@oxlint/plugins'
import type { ScopedEvaluation, StaticValue } from './types'

/**
 * Limits recursive expression visits independently of scoped work and value sizes.
 */
export const MAX_EVALUATION_DEPTH = 256

/**
 * Maximum number of expressions visited in a scoped evaluation.
 */
export const MAX_SCOPED_STEPS = 1024

/**
 * Maximum string length, in UTF-16 code units, allowed in a scoped evaluation.
 */
export const MAX_SCOPED_STRING_LENGTH = 1_000_000

/**
 * Exclusive upper bound on BigInt magnitudes, allowing up to 65,536 bits.
 */
const SCOPED_BIGINT_LIMIT = 1n << 65_536n

/**
 * Consumes one step before evaluating a node and checks the resulting value's size.
 *
 * @param node - The expression charged against the budget.
 * @param evaluation - The scoped state whose remaining steps are decremented.
 * @param evaluateNode - The evaluator to run if a step is available.
 * @returns The evaluator's result, or `undefined` if the visit budget is
 *   exhausted before evaluation or the result exceeds a size cap.
 *
 * @example
 * ```typescript
 * import { evaluate } from './expression'
 * import { evaluateWithinLimits } from './limits'
 *
 * // Inside a Literal visitor for 42.
 * const state = { remaining: 1, resolveIdentifier: () => undefined }
 * evaluateWithinLimits(node, state, expression => evaluate(expression)) // { value: 42 }
 * state.remaining // 0
 * ```
 */
export function evaluateWithinLimits(
  node: ESTree.Expression,
  evaluation: ScopedEvaluation,
  evaluateNode: (
    node: ESTree.Expression,
    evaluation: ScopedEvaluation,
  ) => StaticValue | undefined,
): StaticValue | undefined {
  if (evaluation.remaining-- <= 0) {
    return undefined
  }

  const result = evaluateNode(node, evaluation)
  const value = result?.value

  if (
    (typeof value === 'string' && value.length > MAX_SCOPED_STRING_LENGTH) ||
    (typeof value === 'bigint' &&
      (value >= SCOPED_BIGINT_LIMIT || value <= -SCOPED_BIGINT_LIMIT))
  ) {
    return undefined
  }

  return result
}
