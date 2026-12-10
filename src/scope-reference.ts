import type {
  ESTree,
  Reference,
  Scope,
  SourceCode,
  Variable,
} from '@oxlint/plugins'
import type { NodeOfType } from './ast'
/**
 * Indexes Oxlint's per-file scope references by identifier identity.
 */
const scopeReferences = new WeakMap<
  Scope,
  ReadonlyMap<NodeOfType<'Identifier'>, Reference>
>()

/**
 * Gets the scope manager's reference for an identifier occurrence, when present.
 *
 * @param sourceCode - The current file's Oxlint source code with scope access.
 * @param identifier - The identifier occurrence to look up by node identity.
 * @returns The reference, including unresolved references, or `undefined`
 *   when the scope manager has no reference for the node.
 *
 * @example
 * ```ts
 * // Inside an Identifier visitor.
 * const reference = findReference(context.sourceCode, node)
 * if (reference?.isWrite()) {
 *   context.report({ node, message: 'Unexpected write to this variable.' })
 * }
 * ```
 */
export function findReference(
  sourceCode: Pick<SourceCode, 'getScope'>,
  identifier: NodeOfType<'Identifier'>,
): Reference | undefined {
  for (
    let scope: Scope | null = sourceCode.getScope(identifier);
    scope;
    scope = scope.upper
  ) {
    let references = scopeReferences.get(scope)
    if (!references) {
      const index = new Map<NodeOfType<'Identifier'>, Reference>()
      for (const reference of scope.references) {
        if (!index.has(reference.identifier)) {
          index.set(reference.identifier, reference)
        }
      }
      scopeReferences.set(scope, index)
      references = index
    }
    const reference = references.get(identifier)
    if (reference) {
      return reference
    }
  }
  return undefined
}

/**
 * Finds the initializer of an earlier, unambiguous const binding with no writes.
 */
export function getEarlierConstDefinition(
  variable: Variable | null | undefined,
  reference: NodeOfType<'Identifier'>,
):
  | {
      declarator: ESTree.VariableDeclarator
      name: NodeOfType<'Identifier'>
      init: ESTree.Expression
    }
  | undefined {
  const definition = variable?.defs.length === 1 ? variable.defs[0] : undefined
  if (
    definition?.type !== 'Variable' ||
    definition.parent?.type !== 'VariableDeclaration' ||
    definition.parent.kind !== 'const' ||
    definition.node.type !== 'VariableDeclarator' ||
    !definition.node.init ||
    definition.node.range[1] > reference.range[0] ||
    variable?.references.some(
      candidate => candidate.isWrite() && !candidate.init,
    )
  ) {
    return undefined
  }
  return {
    declarator: definition.node,
    name: definition.name,
    init: definition.node.init,
  }
}
