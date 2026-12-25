import type { ESTree, SourceCode } from '@oxlint/plugins'
import { getExecutionOwner, unwrapExpression } from './ast/nodes'
import type { NodeOfType } from './ast/types'
import { MAX_EVALUATION_DEPTH } from './evaluate/limits'
import {
  findReference,
  getEarlierConstDefinition,
  isWithinInitializedRegion,
} from './scope'

/** Checks declaration order, writes, exports and execution boundaries for local aliases. */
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

/** Gets one unwrapped initializer. Potentially mutable values require a single read. */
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

/** Follows earlier const aliases, stopping at the last safely resolved expression. */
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
