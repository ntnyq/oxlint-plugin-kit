import type { ESTree } from '@oxlint/plugins'
import { getImportedExpressionPath } from '../../analysis/imports/paths'
import type { VueSourceCode } from '../types'

/**
 * Resolves a reference, namespace member or const alias to a named Vue export.
 * @param sourceCode - Scope access for resolving bindings in the current script.
 * @param node - Reference to a Vue export, including a namespace member or const alias.
 * @returns The original name, or `undefined` for default exports, nested paths or unresolved references.
 *
 * @example
 * ```typescript
 * import { getVueApi } from 'oxlint-plugin-kit/vue'
 *
 * // For the identifier state after import { reactive as state } from 'vue'.
 * getVueApi(context.sourceCode, node) // 'reactive'
 * ```
 */
export function getVueApi(
  sourceCode: VueSourceCode,
  node: ESTree.Expression,
): string | undefined {
  const target = getImportedExpressionPath(sourceCode, node)

  if (
    target?.source === 'vue'
    && target.path.length === 1
    && target.path[0] !== 'default'
  ) {
    return target.path[0]
  }

  return undefined
}

/**
 * Shares exact export matching between references and calls.
 * @param api - Resolved export name, if any.
 * @param name - Original export name or list. Omit to match any named Vue API.
 * @param others - Additional export names.
 * @returns Whether the resolved export matches the filter.
 */
export function matchesVueApi(
  api: string | undefined,
  name: string | readonly string[] | undefined,
  others: string[],
): boolean {
  return (
    api !== undefined
    && (name === undefined
      || (typeof name === 'string' ? name === api : name.includes(api))
      || others.includes(api))
  )
}

/**
 * Matches a Vue export reference by any of the supplied original names.
 * @param sourceCode - Scope access for resolving bindings in the current script.
 * @param node - Export reference to inspect.
 * @param name - Original export name or list. Omit to match any named Vue API.
 * @param others - Additional export names.
 * @returns Whether the reference resolves to one of the requested Vue exports.
 *
 * @example
 * ```typescript
 * import { isVueApi } from 'oxlint-plugin-kit/vue'
 *
 * // For Vue.ref after import * as Vue from 'vue'.
 * isVueApi(context.sourceCode, node, ['ref', 'shallowRef']) // true
 * ```
 */
export function isVueApi(
  sourceCode: VueSourceCode,
  node: ESTree.Expression,
  name?: string | readonly string[],
  ...others: string[]
): boolean {
  const api = getVueApi(sourceCode, node)

  return matchesVueApi(api, name, others)
}
