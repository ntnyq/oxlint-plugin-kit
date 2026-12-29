import type { ESTree } from '@oxlint/plugins'
import { unwrapExpression } from '../../analysis/ast/nodes'
import { getStaticPropertyName } from '../../analysis/property-name'
import { resolveExpression } from '../../analysis/resolve'
import { findReference, getEarlierConstDefinition } from '../../analysis/scope'
import { isVueApiCall } from '../api/calls'
import {
  BUILT_IN_VUE_LIFECYCLE_HOOKS,
  BUILT_IN_VUE_REF_APIS,
} from '../constants'
import type { VueSourceCode } from '../types'

/**
 * Checks for a Vue factory that creates an individual ref.
 * @param sourceCode - Scope access for resolving bindings in the current script.
 * @param node - Call expression to inspect.
 * @returns Whether the callee resolves to a single-ref factory such as `ref` or `toRef`, excluding `computed` and `toRefs`.
 *
 * @example
 * ```typescript
 * import { isVueRefCall } from 'oxlint-plugin-kit/vue'
 *
 * // For shallowRef(0) imported from 'vue'.
 * isVueRefCall(context.sourceCode, node) // true
 * ```
 */
export function isVueRefCall(
  sourceCode: VueSourceCode,
  node: ESTree.CallExpression,
): boolean {
  return isVueApiCall(sourceCode, node, BUILT_IN_VUE_REF_APIS)
}

/**
 * Checks for reactive or shallowReactive.
 * @param sourceCode - Scope access for resolving bindings in the current script.
 * @param node - Call expression to inspect.
 * @returns Whether the callee resolves to `reactive` or `shallowReactive`.
 *
 * @example
 * ```typescript
 * import { isVueReactiveCall } from 'oxlint-plugin-kit/vue'
 *
 * // For reactive({}) imported from 'vue'.
 * isVueReactiveCall(context.sourceCode, node) // true
 * ```
 */
export function isVueReactiveCall(
  sourceCode: VueSourceCode,
  node: ESTree.CallExpression,
): boolean {
  return isVueApiCall(sourceCode, node, 'reactive', 'shallowReactive')
}

/**
 * Checks for a Vue computed call with either getter or options syntax.
 * @param sourceCode - Scope access for resolving bindings in the current script.
 * @param node - Call expression to inspect.
 * @returns Whether the callee resolves to `computed` regardless of argument syntax.
 *
 * @example
 * ```typescript
 * import { isVueComputedCall } from 'oxlint-plugin-kit/vue'
 *
 * // For computed(() => count.value) imported from 'vue'.
 * isVueComputedCall(context.sourceCode, node) // true
 * ```
 */
export function isVueComputedCall(
  sourceCode: VueSourceCode,
  node: ESTree.CallExpression,
): boolean {
  return isVueApiCall(sourceCode, node, 'computed')
}

/**
 * Checks for watch or a watchEffect variant.
 * @param sourceCode - Scope access for resolving bindings in the current script.
 * @param node - Call expression to inspect.
 * @returns Whether the callee resolves to `watch`, `watchEffect`, `watchPostEffect` or `watchSyncEffect`.
 *
 * @example
 * ```typescript
 * import { isVueWatchCall } from 'oxlint-plugin-kit/vue'
 *
 * // For watchEffect(render) imported from 'vue'.
 * isVueWatchCall(context.sourceCode, node) // true
 * ```
 */
export function isVueWatchCall(
  sourceCode: VueSourceCode,
  node: ESTree.CallExpression,
): boolean {
  return isVueApiCall(sourceCode, node, [
    'watch',
    'watchEffect',
    'watchPostEffect',
    'watchSyncEffect',
  ])
}

/**
 * Checks for a component lifecycle hook registration.
 * @param sourceCode - Scope access for resolving bindings in the current script.
 * @param node - Call expression to inspect.
 * @returns Whether the callee resolves to a supported component lifecycle hook.
 *
 * @example
 * ```typescript
 * import { isVueLifecycleHookCall } from 'oxlint-plugin-kit/vue'
 *
 * // For onMounted(load) imported from 'vue'.
 * isVueLifecycleHookCall(context.sourceCode, node) // true
 * ```
 */
export function isVueLifecycleHookCall(
  sourceCode: VueSourceCode,
  node: ESTree.CallExpression,
): boolean {
  return isVueApiCall(sourceCode, node, BUILT_IN_VUE_LIFECYCLE_HOOKS)
}

/**
 * Follows plain const bindings to the call that produced a ref or computed ref.
 * @param sourceCode - Scope access for resolving bindings in the current script.
 * @param node - Expression to trace through earlier const bindings.
 * @returns The original creation call, or `undefined` for mutable, destructured or unknown sources.
 *
 * @example
 * ```typescript
 * import { getVueRefSource } from 'oxlint-plugin-kit/vue'
 *
 * // For a reference to count after const count = ref(0).
 * getVueRefSource(context.sourceCode, node)?.type // 'CallExpression'
 * ```
 */
export function getVueRefSource(
  sourceCode: VueSourceCode,
  node: ESTree.Expression,
): ESTree.CallExpression | undefined {
  let current = unwrapExpression(node)

  // Each initializer precedes its reference. Multiple reads preserve ref identity.
  while (current.type === 'Identifier') {
    const variable = findReference(sourceCode, current)?.resolved
    const definition = getEarlierConstDefinition(variable, current)

    if (!definition || definition.declarator.id !== definition.name) {
      return undefined
    }

    current = unwrapExpression(definition.init)
  }

  return current.type === 'CallExpression'
    && isVueApiCall(sourceCode, current, BUILT_IN_VUE_REF_APIS, 'computed')
    ? current
    : undefined
}

/**
 * Checks whether an expression resolves to a known ref creation call.
 * @param sourceCode - Scope access for resolving bindings in the current script.
 * @param node - Expression to trace through earlier const bindings.
 * @returns Whether the expression traces to an individual ref factory or `computed`.
 *
 * @example
 * ```typescript
 * import { isVueRef } from 'oxlint-plugin-kit/vue'
 *
 * // For a reference to total after const total = computed(sum).
 * isVueRef(context.sourceCode, node) // true
 * ```
 */
export function isVueRef(
  sourceCode: VueSourceCode,
  node: ESTree.Expression,
): boolean {
  return getVueRefSource(sourceCode, node) !== undefined
}

/**
 * Matches a static value property access on a known ref.
 * @param sourceCode - Scope access for resolving bindings in the current script.
 * @param node - Member access to inspect, including optional chains.
 * @returns Whether the static property name is `value` and the object resolves to a ref.
 *
 * @example
 * ```typescript
 * import { isVueRefValue } from 'oxlint-plugin-kit/vue'
 *
 * // For count?.value after const count = ref(0).
 * isVueRefValue(context.sourceCode, node) // true
 * ```
 */
export function isVueRefValue(
  sourceCode: VueSourceCode,
  node: ESTree.Expression,
): boolean {
  const member = unwrapExpression(node, { unwrapChain: true })

  return (
    member.type === 'MemberExpression'
    && member.object.type !== 'Super'
    && getStaticPropertyName(member, sourceCode) === 'value'
    && isVueRef(sourceCode, member.object)
  )
}

/**
 * Returns explicit watch sources in order, preserving the source expressions.
 * @param sourceCode - Scope access for resolving bindings in the current script.
 * @param node - Call expression to inspect.
 * @returns The original sources, or `undefined` for non-`watch` calls, missing sources, holes or spreads.
 *
 * @example
 * ```typescript
 * import { getVueWatchSources } from 'oxlint-plugin-kit/vue'
 *
 * // For watch([count, getter], callback).
 * getVueWatchSources(context.sourceCode, node)?.length // 2
 * ```
 */
export function getVueWatchSources(
  sourceCode: VueSourceCode,
  node: ESTree.CallExpression,
): ESTree.Expression[] | undefined {
  const first = node.arguments[0]

  if (
    !first
    || first.type === 'SpreadElement'
    || !isVueApiCall(sourceCode, node, 'watch')
  ) {
    return undefined
  }

  const input = resolveExpression(first, sourceCode)

  if (input.type !== 'ArrayExpression') {
    return [first]
  }

  const sources: ESTree.Expression[] = []

  for (const element of input.elements) {
    if (!element || element.type === 'SpreadElement') {
      return undefined
    }

    sources.push(element)
  }

  return sources
}
