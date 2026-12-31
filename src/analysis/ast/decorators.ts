import type { ESTree, SourceCode } from '@oxlint/plugins'
import { getStaticPropertyName } from '../property-name'
import { unwrapExpression } from './nodes'

/**
 * Gets the decorators attached directly to a node in source order.
 *
 * @param node - The node to inspect, including nodes without a decorators field.
 * @returns A read-only view of the original decorators, or an empty array when none are present.
 *
 * @example
 * ```typescript
 * import { getNodeDecorators } from 'oxlint-plugin-kit'
 *
 * // Inside a ClassDeclaration visitor for @sealed @logged class Service {}.
 * getNodeDecorators(node).length // 2
 * ```
 */
export function getNodeDecorators(
  node: ESTree.Node,
): readonly ESTree.Decorator[] {
  return 'decorators' in node ? (node.decorators ?? []) : []
}

/**
 * Gets the identifier or dotted member path of a decorator or its factory.
 *
 * @param decorator - The decorator whose expression to inspect.
 * @param [sourceCode] - Scope access for resolving constants in computed keys.
 * @returns The qualified name, or `undefined` when the expression cannot be
 *   represented as an unambiguous identifier-rooted path.
 *
 * @example
 * ```typescript
 * import { getDecoratorName } from 'oxlint-plugin-kit'
 *
 * // Inside a Decorator visitor for @http.route('/users').
 * getDecoratorName(node) // 'http.route'
 * ```
 */
export function getDecoratorName(
  decorator: ESTree.Decorator,
  sourceCode?: Pick<SourceCode, 'getScope'>,
): string | undefined {
  let expression = unwrapExpression(decorator.expression)

  if (expression.type === 'CallExpression') {
    expression = unwrapExpression(expression.callee)
  }

  if (expression.type === 'Identifier') {
    return expression.name
  }

  const names: string[] = []

  while (expression.type === 'MemberExpression') {
    const name = getStaticPropertyName(expression, sourceCode)

    // A dotted key would be indistinguishable from multiple member accesses.
    if (!name || name.includes('.')) {
      return undefined
    }

    names.push(name)
    expression = unwrapExpression(expression.object)
  }

  if (expression.type !== 'Identifier') {
    return undefined
  }

  names.push(expression.name)

  return names.toReversed().join('.')
}
