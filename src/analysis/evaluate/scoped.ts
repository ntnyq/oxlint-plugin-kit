import type { ESTree, SourceCode } from '@oxlint/plugins'
import type { NodeOfType } from '../ast/types'
import { findReference, getEarlierConstDefinition } from '../scope'
import { evaluate } from './expression'
import { MAX_SCOPED_STEPS } from './limits'
import type { ScopedEvaluation, StaticValue } from './types'

/**
 * Evaluates an expression with a per-call cache of earlier const initializers.
 *
 * @param node - The expression to evaluate using lexical bindings.
 * @param sourceCode - Scope access for the current file.
 * @returns The wrapped primitive, or `undefined` if resolution fails or exceeds a limit.
 *
 * @example
 * ```typescript
 * import { evaluateScoped } from './scoped'
 *
 * // Inside a BinaryExpression visitor for base + 1, after const base = 2.
 * evaluateScoped(node, context.sourceCode) // { value: 3 }
 * ```
 */
export function evaluateScoped(
  node: ESTree.Expression,
  sourceCode: Pick<SourceCode, 'getScope'>,
): StaticValue | undefined {
  const values = new Map<ESTree.Expression, StaticValue | undefined>()
  const evaluation: ScopedEvaluation = {
    remaining: MAX_SCOPED_STEPS,
    resolveIdentifier,
  }

  /**
   * Reuses the result of each eligible const initializer within this evaluation.
   *
   * @param identifier - The identifier to resolve in its lexical scope.
   * @param evaluateInitializer - Visits an uncached initializer one level deeper.
   * @returns The wrapped value, or `undefined` for an unsafe or unknown binding.
   */
  function resolveIdentifier(
    identifier: NodeOfType<'Identifier'>,
    evaluateInitializer: (node: ESTree.Expression) => StaticValue | undefined,
  ): StaticValue | undefined {
    const reference = findReference(sourceCode, identifier)
    const definition = getEarlierConstDefinition(
      reference?.resolved,
      identifier,
    )

    if (
      !definition ||
      definition.declarator.id !== definition.name ||
      !isWithinInitializedRegion(definition.declarator, identifier)
    ) {
      return undefined
    }

    // Use has() because a failed evaluation also caches `undefined`.
    if (!values.has(definition.init)) {
      values.set(definition.init, evaluateInitializer(definition.init))
    }

    return values.get(definition.init)
  }

  return evaluate(node, evaluation)
}

/**
 * Requires the reference to run in the declaration's enclosing region.
 * Hoisted functions can be called before a later const is initialized.
 *
 * @param declarator - The const declarator whose initializer would be evaluated.
 * @param identifier - The reference to that binding.
 * @returns Whether the reference reaches the declaration region without crossing
 *   a function declaration or a `with` statement.
 */
function isWithinInitializedRegion(
  declarator: ESTree.VariableDeclarator,
  identifier: NodeOfType<'Identifier'>,
): boolean {
  let region = declarator.parent.parent

  if (region?.type === 'ExportNamedDeclaration') {
    region = region.parent
  }

  for (
    let parent: ESTree.Node | null = identifier.parent;
    parent;
    parent = parent.parent
  ) {
    if (parent === region) {
      return true
    }

    if (
      parent.type === 'FunctionDeclaration' ||
      parent.type === 'WithStatement'
    ) {
      return false
    }
  }

  return false
}
