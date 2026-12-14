import type { ESTree } from '@oxlint/plugins'
import type { NodeOfType } from '../ast/types'

/**
 * The result of successfully evaluating an expression to a JavaScript
 * primitive.
 */
export interface StaticValue {
  /**
   * The known value, including `undefined` for expressions such as `void 0`.
   */
  value: string | number | bigint | boolean | null | undefined
}

/**
 * The shared budget and identifier resolver for one scoped evaluation.
 */
export interface ScopedEvaluation {
  /**
   * The remaining expression visits, including visits to const initializers. A
   * value of zero or less blocks the next visit.
   */
  remaining: number

  /**
   * Resolves an identifier to a primitive using its lexical binding.
   *
   * @example
   *   Resolve the use of `base` in `base + 1` after `const base = 2`.
   *   ```typescript
   *   evaluation.resolveIdentifier(expression, evaluateChild) // { value: 2 }
   *   ```
   *
   * @param identifier - The identifier occurrence to resolve.
   * @param evaluateInitializer - Evaluates the initializer one level deeper
   *   using the same step budget.
   * @returns The wrapped primitive, or `undefined` if the binding cannot be
   *   evaluated.
   */
  resolveIdentifier(
    identifier: NodeOfType<'Identifier'>,
    evaluateInitializer: (node: ESTree.Expression) => StaticValue | undefined,
  ): StaticValue | undefined
}
