import type { ESTree, SourceCode } from '@oxlint/plugins'
import { getImportedCalleePath } from '../analysis/imports/paths'
import { isVueCompilerMacro } from './compiler-macro'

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
  sourceCode: Pick<SourceCode, 'getScope'>,
  node: ESTree.CallExpression,
): string | undefined {
  const target = getImportedCalleePath(sourceCode, node)

  if (
    target?.source === 'vue' &&
    target.path.length === 1 &&
    target.path[0] !== 'default' &&
    !isVueCompilerMacro(sourceCode, node)
  ) {
    return target.path[0]
  }

  return undefined
}

/**
 * Checks whether a call resolves to a named Vue export.
 * @param sourceCode - Oxlint source code used to resolve bindings in the current script.
 * @param node - Call to inspect.
 * @param name - Original export name. Omit to match any named Vue API.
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
  sourceCode: Pick<SourceCode, 'getScope'>,
  node: ESTree.CallExpression,
  name?: string,
): boolean {
  const api = getVueApiCall(sourceCode, node)

  return api !== undefined && (name === undefined || name === api)
}
