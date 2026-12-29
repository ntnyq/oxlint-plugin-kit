import type { ESTree } from '@oxlint/plugins'
import { resolveExpression } from '../../analysis/resolve'
import { getStaticObjectFields } from '../object'
import type { VueSourceCode } from '../types'
import { isVueComputedCall } from './reactivity'

/**
 * Resolves a computed callback or writable options method through const aliases.
 * @param sourceCode - Scope access for resolving bindings in the current script.
 * @param node - Call expression to inspect.
 * @param key - Accessor to select. A standalone callback supplies only the getter.
 * @returns The function expression or arrow function, or `undefined` if unavailable.
 */
function getComputedFunction(
  sourceCode: VueSourceCode,
  node: ESTree.CallExpression,
  key: 'get' | 'set',
) {
  const first = node.arguments[0]

  if (
    !first
    || first.type === 'SpreadElement'
    || !isVueComputedCall(sourceCode, node)
  ) {
    return undefined
  }

  const input = resolveExpression(first, sourceCode)
  const value =
    input.type === 'ObjectExpression'
      ? getStaticObjectFields(sourceCode, input)?.get(key)?.value
      : key === 'get'
        ? input
        : undefined
  const fn = value && resolveExpression(value, sourceCode)

  return fn?.type === 'FunctionExpression'
    || fn?.type === 'ArrowFunctionExpression'
    ? fn
    : undefined
}

/**
 * Returns the getter function of a readonly or writable Vue computed call.
 * @param sourceCode - Scope access for resolving bindings in the current script.
 * @param node - Call expression to inspect.
 * @returns The getter expression, or `undefined` for a missing or unresolved getter or an unmatched call.
 *
 * @example
 * ```typescript
 * import { getVueComputedGetter } from 'oxlint-plugin-kit/vue'
 *
 * // For computed(() => count.value).
 * getVueComputedGetter(context.sourceCode, node)?.type // 'ArrowFunctionExpression'
 * ```
 */
export function getVueComputedGetter(
  sourceCode: VueSourceCode,
  node: ESTree.CallExpression,
) {
  return getComputedFunction(sourceCode, node, 'get')
}

/**
 * Returns the setter function of a writable Vue computed call.
 * @param sourceCode - Scope access for resolving bindings in the current script.
 * @param node - Call expression to inspect.
 * @returns The setter expression, or `undefined` for a missing or unresolved setter or an unmatched call.
 *
 * @example
 * ```typescript
 * import { getVueComputedSetter } from 'oxlint-plugin-kit/vue'
 *
 * // For computed({ get: read, set(value) { count.value = value } }).
 * getVueComputedSetter(context.sourceCode, node)?.type // 'FunctionExpression'
 * ```
 */
export function getVueComputedSetter(
  sourceCode: VueSourceCode,
  node: ESTree.CallExpression,
) {
  return getComputedFunction(sourceCode, node, 'set')
}
