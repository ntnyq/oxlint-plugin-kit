import type { ESTree } from '@oxlint/plugins'
import { getStaticObject } from '../analysis/evaluate/object'
import type { Field, VueSourceCode } from './types'

/**
 * Returns the statically known fields of an object expression.
 *
 * @param source - Scope access for resolving bindings in the current script.
 * @param node - Expression to resolve to an object literal.
 * @returns Properties that survive later writes, or `undefined` if the object cannot be analyzed.
 */
export function getStaticObjectFields(
  source: VueSourceCode,
  node: ESTree.Expression,
) {
  return getStaticObject(node, source)?.properties as
    | ReadonlyMap<string, Field>
    | undefined
}
