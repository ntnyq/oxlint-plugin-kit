import type { ESTree, SourceCode } from '@oxlint/plugins'
import { getExecutionOwner, unwrapExpression } from './ast/nodes'
import type { NodeOfType } from './ast/types'
import { MAX_EVALUATION_DEPTH } from './evaluate/limits'
import {
  findReference,
  getEarlierConstDefinition,
  isWithinInitializedRegion,
} from './scope'

/**
 * Checks declaration order, writes, exports and execution boundaries for local aliases.
 *
 * @param node - The identifier use that must follow initialization.
 * @param sourceCode - Scope access for finding the referenced binding.
 * @returns The binding and its declaration, or `undefined` if the reference
 *   crosses an execution boundary or fails the local binding checks.
 */
export function getLocalConstDefinition(
  node: NodeOfType<'Identifier'>,
  sourceCode: Pick<SourceCode, 'getScope'>,
) {
  const variable = findReference(sourceCode, node)?.resolved
  const definition = getEarlierConstDefinition(variable, node)

  if (
    !variable ||
    !definition ||
    definition.declarator.parent.parent?.type === 'ExportNamedDeclaration' ||
    !isWithinInitializedRegion(definition.declarator, node) ||
    getExecutionOwner(definition.declarator) !== getExecutionOwner(node)
  ) {
    return undefined
  }

  return {
    ...definition,
    variable,
  }
}

/**
 * Gets one unwrapped initializer. Potentially mutable values require a single read.
 *
 * @param node - A reference to a plain identifier binding.
 * @param sourceCode - Scope access for checking the declaration and other reads.
 * @returns The initializer after one lookup, or `undefined` for destructuring
 *   or when the binding cannot be safely followed.
 *
 * @example
 * ```typescript
 * import { getConstInitializer } from 'oxlint-plugin-kit'
 *
 * // Inside an Identifier visitor for alias in use(alias), after const alias = options.
 * getConstInitializer(node, context.sourceCode)?.type // 'Identifier'
 * ```
 */
export function getConstInitializer(
  node: NodeOfType<'Identifier'>,
  sourceCode: Pick<SourceCode, 'getScope'>,
): ESTree.Expression | undefined {
  const definition = getLocalConstDefinition(node, sourceCode)

  if (!definition || definition.declarator.id !== definition.name) {
    return undefined
  }

  const init = unwrapExpression(definition.init)

  if (
    (init.type !== 'Literal' || 'regex' in init) &&
    init.type !== 'TemplateLiteral' &&
    init.type !== 'UnaryExpression' &&
    definition.variable.references.some(
      ref => ref.isRead() && ref.identifier !== node,
    )
  ) {
    return undefined
  }

  return init
}

/**
 * Follows earlier const aliases, stopping at the last safely resolved expression.
 *
 * @param node - The expression to unwrap and trace through local bindings.
 * @param sourceCode - Scope access for checking each alias.
 * @returns The unwrapped expression reached before a lookup fails or the
 *   depth limit is reached. Optional chains are preserved.
 *
 * @example
 * ```typescript
 * import { resolveExpression } from 'oxlint-plugin-kit'
 *
 * // For alias in use(alias), after const options = {}; const alias = options.
 * resolveExpression(node, context.sourceCode).type // 'ObjectExpression'
 * ```
 */
export function resolveExpression(
  node: ESTree.Expression,
  sourceCode: Pick<SourceCode, 'getScope'>,
): ESTree.Expression {
  let current = unwrapExpression(node)

  for (
    let depth = 0;
    current.type === 'Identifier' && depth < MAX_EVALUATION_DEPTH;
    depth++
  ) {
    const init = getConstInitializer(current, sourceCode)

    if (!init) {
      break
    }

    current = unwrapExpression(init)
  }

  return current
}
