import type { ESTree, SourceCode } from '@oxlint/plugins'
import { unwrapExpression } from '../ast/nodes'
import { isGlobalIdentifier } from '../globals'
import { resolveExpression } from '../resolve'
import { getStaticValue } from './static-value'

/**
 * Checks whether a value cannot be called as an ordinary function.
 * Unknown values, including arbitrary call results, return false.
 *
 * @param node - The expression used as a potential function.
 * @param [sourceCode] - Scope access for following constants and checking
 *   whether `undefined` is shadowed.
 * @returns `true` only when the value is known to be non-callable.
 *
 * @example
 * ```typescript
 * import { isDefinitelyNonCallable } from 'oxlint-plugin-kit'
 *
 * // Inside an ExpressionStatement visitor for getHandler().
 * isDefinitelyNonCallable(node.expression) // false
 * ```
 */
export function isDefinitelyNonCallable(
  node: ESTree.Expression,
  sourceCode?: Pick<SourceCode, 'getScope'>,
): boolean {
  const expression = sourceCode
    ? resolveExpression(node, sourceCode)
    : unwrapExpression(node)

  switch (expression.type) {
    case 'ClassExpression':
      return expression.decorators.length === 0
    case 'ArrayExpression':
    case 'Literal':
    case 'ObjectExpression':
    case 'TemplateLiteral':
    case 'UnaryExpression':
      return true
    case 'Identifier':
      return (
        !!sourceCode &&
        isGlobalIdentifier(expression, sourceCode, 'undefined', {
          allowUnresolved: true,
        })
      )
    default:
      return getStaticValue(expression, sourceCode) !== undefined
  }
}
