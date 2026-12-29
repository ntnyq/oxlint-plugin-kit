import type { ESTree, SourceCode } from '@oxlint/plugins'
import { evaluate } from './expression'
import { evaluateScoped } from './scoped'
import type { StaticValue } from './types'

/**
 * Evaluates supported primitive expressions. With scope access, it can also
 * follow earlier const initializers for plain identifier bindings.
 * Both forms limit nesting depth. Scoped evaluation also limits the number
 * of expression visits, string length, and BigInt magnitude.
 *
 * @param node - The AST expression to evaluate.
 * @param sourceCode - The current file's source code, or `undefined` to
 *   evaluate without resolving bindings.
 * @returns A wrapper containing the known primitive, which can itself be
 *   `undefined`. A bare `undefined` means evaluation failed or exceeded a limit.
 *
 * @example
 * ```typescript
 * import { getStaticValue } from 'oxlint-plugin-kit'
 *
 * // Inside a BinaryExpression visitor for base + 1, after const base = 2.
 * getStaticValue(node, context.sourceCode) // { value: 3 }
 * ```
 */
export function getStaticValue(
  node: ESTree.Expression,
  sourceCode: Pick<SourceCode, 'getScope'> | undefined,
): StaticValue | undefined

/**
 * Evaluates supported expressions without resolving identifier bindings.
 *
 * @param node - The AST expression to evaluate.
 * @returns A wrapper for the known primitive, or `undefined` if evaluation
 *   fails or exceeds the nesting depth limit.
 *
 * @example
 * ```typescript
 * import { getStaticValue } from 'oxlint-plugin-kit'
 *
 * // Inside an ExpressionStatement visitor for void 0.
 * getStaticValue(node.expression) // { value: undefined }
 * ```
 */
export function getStaticValue(node: ESTree.Expression): StaticValue | undefined

/**
 * Selects scoped evaluation when a scope lookup is available.
 *
 * @param node - The AST expression to evaluate.
 * @param [sourceCode] - Scope access for resolving earlier const initializers.
 *   Omitting it evaluates without resolving bindings.
 * @returns A wrapper for the known primitive, or `undefined` if evaluation fails.
 *
 * @example
 * ```typescript
 * import { getStaticValue } from 'oxlint-plugin-kit'
 *
 * // Inside an Identifier visitor for the use of size after const size = 0.
 * getStaticValue(node) // undefined
 * getStaticValue(node, context.sourceCode) // { value: 0 }
 * ```
 */
export function getStaticValue(
  node: ESTree.Expression,
  sourceCode: Pick<SourceCode, 'getScope'> | undefined = undefined,
): StaticValue | undefined {
  if (typeof sourceCode?.getScope !== 'function') {
    return evaluate(node)
  }

  return evaluateScoped(node, sourceCode)
}
