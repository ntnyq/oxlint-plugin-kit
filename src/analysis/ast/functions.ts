import type { ESTree } from '@oxlint/plugins'

/**
 * Gets the original expression from a concise arrow or a final return preceded
 * only by directives and const declarations. Async and generator flags are
 * left to the caller since this inspects syntax, not the result of invocation.
 *
 * @param node - The function whose body to inspect.
 * @returns The expression with its original wrappers, or `undefined` when
 *   the body is absent or does not match either form.
 *
 * @example
 * ```typescript
 * import { getFunctionReturnExpression } from 'oxlint-plugin-kit'
 *
 * // Inside a FunctionDeclaration visitor for function f() { const n = 1; return n }
 * getFunctionReturnExpression(node)?.type // 'Identifier'
 * ```
 */
export function getFunctionReturnExpression(
  node: ESTree.Function | ESTree.ArrowFunctionExpression,
): ESTree.Expression | undefined {
  const { body } = node

  if (!body || body.type !== 'BlockStatement') {
    return body ?? undefined
  }

  const last = body.body.at(-1)

  if (last?.type !== 'ReturnStatement' || !last.argument) {
    return undefined
  }

  for (const statement of body.body) {
    if (statement === last) {
      break
    }

    if (
      statement.type === 'ExpressionStatement' &&
      typeof statement.directive === 'string'
    ) {
      continue
    }

    if (
      statement.type !== 'VariableDeclaration' ||
      statement.kind !== 'const'
    ) {
      return undefined
    }
  }

  return last.argument
}
