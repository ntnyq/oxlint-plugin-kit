import type { ESTree } from '@oxlint/plugins'
import { isVueCompilerMacro } from '../macros/compiler'
import type { VueSourceCode } from '../types'
import { getVueApi, matchesVueApi } from './bindings'

/**
 * Checks for a case-sensitive `.vue` suffix.
 * @param filename - Filename supplied by Oxlint.
 * @returns Whether the filename ends in `.vue`.
 *
 * @example
 * ```typescript
 * import { isVueFile } from 'oxlint-plugin-kit/vue'
 *
 * isVueFile('Card.vue') // true
 * ```
 */
export function isVueFile(filename: string): boolean {
  return filename.endsWith('.vue')
}

/**
 * Traces named imports, namespace members and const aliases to a Vue export.
 * Recognized compiler macros take precedence over imported APIs.
 * @param sourceCode - Oxlint source code used to resolve bindings in the current script.
 * @param node - Call to inspect.
 * @returns The export name, or `undefined` for a macro, default export, nested path or unresolved call.
 *
 * @example
 * ```typescript
 * import { getVueApiCall } from 'oxlint-plugin-kit/vue'
 *
 * // For Vue.ref(0) after import * as Vue from 'vue'.
 * getVueApiCall(context.sourceCode, node) // 'ref'
 * ```
 */
export function getVueApiCall(
  sourceCode: VueSourceCode,
  node: ESTree.CallExpression,
): string | undefined {
  const api = getVueApi(sourceCode, node.callee)

  return api !== undefined && !isVueCompilerMacro(sourceCode, node)
    ? api
    : undefined
}

/**
 * Checks whether a call resolves to a named Vue export.
 * @param sourceCode - Oxlint source code used to resolve bindings in the current script.
 * @param node - Call to inspect.
 * @param name - Original export name or list. Omit to match any named Vue API.
 * @param others - Additional export names.
 * @returns Whether the call matches the requested API after excluding compiler macros.
 *
 * @example
 * ```typescript
 * import { isVueApiCall } from 'oxlint-plugin-kit/vue'
 *
 * // For observe(count, handler) after import { watch as observe } from 'vue'.
 * isVueApiCall(context.sourceCode, node, 'watch') // true
 * ```
 */
export function isVueApiCall(
  sourceCode: VueSourceCode,
  node: ESTree.CallExpression,
  name?: string | readonly string[],
  ...others: string[]
): boolean {
  const api = getVueApiCall(sourceCode, node)

  return matchesVueApi(api, name, others)
}
