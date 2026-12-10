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
   * The remaining expression visits, including visits to const initializers.
   */
  remaining: number

  /**
   * Resolves an identifier to a primitive using its lexical binding.
   *
   * @param identifier - The identifier occurrence to resolve.
   * @returns The known primitive, or `undefined` if the binding cannot be
   *   evaluated.
   */
  resolveIdentifier(
    identifier: NodeOfType<'Identifier'>,
  ): StaticValue | undefined
}
