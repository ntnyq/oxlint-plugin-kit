import type { ESTree, SourceCode, Variable } from '@oxlint/plugins'
import { isInsideDeferredFunction } from './ast/functions'
import { getReferencesInRange, getRuntimeReadVariable } from './scope'

/**
 * Controls which reads contribute to a node's direct dependencies.
 */
export interface NodeDependenciesOptions {
  /**
   * Include reads inside deferred functions nested below the inspected node.
   * @default true
   */
  includeDeferred?: boolean
}

/**
 * Collects external bindings read by a node, without following their initializers.
 *
 * @param node - The subtree to inspect and the exclusive boundary for deferred functions.
 * @param sourceCode - The current file's AST and scope manager.
 * @param [options] - Set `includeDeferred` to false to skip deferred reads.
 * @returns Each externally declared variable once, in order of its first included read.
 *   Unresolved names, predefined globals and type-only references are excluded.
 *
 * @example
 * ```typescript
 * import { getNodeDependencies } from 'oxlint-plugin-kit'
 *
 * // For the last declarator in const a = 1, b = 2, sum = b + a + b.
 * getNodeDependencies(node, context.sourceCode).map(v => v.name) // ['b', 'a']
 * ```
 */
export function getNodeDependencies(
  node: ESTree.Node,
  sourceCode: Pick<SourceCode, 'ast' | 'scopeManager'>,
  options?: NodeDependenciesOptions,
): readonly Variable[] {
  const dependencies = new Set<Variable>()
  const [start, end] = node.range

  for (const reference of getReferencesInRange(sourceCode, node)) {
    const variable = getRuntimeReadVariable(reference)

    if (!variable || dependencies.has(variable)) {
      continue
    }

    if (
      options?.includeDeferred === false
      && isInsideDeferredFunction(reference.identifier, node)
    ) {
      continue
    }

    // Check binding identifiers so destructuring and parameters use their own ranges.
    if (
      variable.defs.some(
        ({ name }) => start <= name.range[0] && name.range[1] <= end,
      )
    ) {
      continue
    }

    dependencies.add(variable)
  }

  return [...dependencies]
}
