import type { ESTree, SourceCode } from '@oxlint/plugins'
import { getStaticValue } from './static-value'

/**
 * Returns a statically known string, without coercing other primitives.
 *
 * @param node - The expression to evaluate.
 * @param [sourceCode] - Scope access for resolving constant references.
 * @returns The string, including an empty string, or `undefined` for
 *   unknown values and other primitives.
 *
 * @example
 * ```typescript
 * import { getStaticString } from 'oxlint-plugin-kit'
 *
 * // Inside an ExpressionStatement visitor for 'pre' + 'fix'.
 * getStaticString(node.expression) // 'prefix'
 * ```
 */
export function getStaticString(
  node: ESTree.Expression,
  sourceCode?: Pick<SourceCode, 'getScope'>,
): string | undefined {
  const value = getStaticValue(node, sourceCode)?.value

  return typeof value === 'string' ? value : undefined
}
