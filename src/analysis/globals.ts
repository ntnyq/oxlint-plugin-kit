import type { ESTree, SourceCode } from '@oxlint/plugins'
import { unwrapExpression } from './ast/nodes'
import { MAX_EVALUATION_DEPTH } from './evaluate/limits'
import { getStaticPropertyName } from './property-name'
import { getLocalConstDefinition } from './resolve'
import { findReference } from './scope'

/**
 * Controls which global objects and unresolved references are accepted.
 */
export interface GlobalNameOptions {
  /**
   * Global identifiers whose static members count as global names.
   * Supplying a list replaces the default roots.
   * @default ['globalThis', 'window']
   */
  globalObjects?: readonly string[]

  /**
   * Accept unresolved references as globals during scope lookup.
   * @default false
   */
  allowUnresolved?: boolean
}

/**
 * Checks a direct global reference, excluding local declarations and property names.
 *
 * @param node - The potential identifier reference, including any wrappers.
 * @param sourceCode - Scope access for distinguishing globals from local bindings.
 * @param [name] - Restrict the match to this identifier name.
 * @param [options] - Whether to accept unresolved references.
 * @returns Whether the reference matches a global under the supplied options.
 *
 * @example
 * ```typescript
 * import { isGlobalIdentifier } from 'oxlint-plugin-kit'
 *
 * // Inside a CallExpression visitor for fetch(url) with fetch declared as a global.
 * isGlobalIdentifier(node.callee, context.sourceCode, 'fetch') // true
 * ```
 */
export function isGlobalIdentifier(
  node: ESTree.Node,
  sourceCode: Pick<SourceCode, 'getScope'>,
  name?: string,
  options?: Pick<GlobalNameOptions, 'allowUnresolved'>,
): boolean {
  const value = unwrapExpression(node)

  if (
    value.type !== 'Identifier' ||
    (name !== undefined && value.name !== name)
  ) {
    return false
  }

  const reference = findReference(sourceCode, value)

  if (!reference) {
    return false
  }

  return reference.resolved
    ? reference.resolved.defs.length === 0
    : !!options?.allowUnresolved
}

/**
 * Resolves global references, static global object members and local const aliases.
 *
 * @param node - The reference, alias, or member access to resolve.
 * @param sourceCode - Scope access for checking bindings and computed keys.
 * @param [options] - Global object names and handling of unresolved references.
 * @returns The global name, or `undefined` if the reference cannot be traced
 *   to a global within the alias depth limit.
 *
 * @example
 * ```typescript
 * import { getGlobalName } from 'oxlint-plugin-kit'
 *
 * // Inside a CallExpression visitor for self.fetch(url) with self configured as a global.
 * getGlobalName(node.callee, context.sourceCode, { globalObjects: ['self'] }) // 'fetch'
 * ```
 */
export function getGlobalName(
  node: ESTree.Node,
  sourceCode: Pick<SourceCode, 'getScope'>,
  options: GlobalNameOptions = {},
): string | undefined {
  const roots = options.globalObjects ?? ['globalThis', 'window']
  let current = unwrapExpression(node, { unwrapChain: true })

  for (let depth = 0; depth <= MAX_EVALUATION_DEPTH; depth++) {
    if (current.type === 'MemberExpression') {
      return isRoot(current.object)
        ? getStaticPropertyName(current, sourceCode)
        : undefined
    }

    if (current.type !== 'Identifier') {
      return undefined
    }

    if (isGlobalIdentifier(current, sourceCode, undefined, options)) {
      return current.name
    }

    const binding = getLocalConstDefinition(current, sourceCode)

    if (!binding) {
      return undefined
    }

    const id = binding.declarator.id

    if (id.type === 'Identifier') {
      current = unwrapExpression(binding.init, { unwrapChain: true })
      continue
    }

    if (id.type === 'ObjectPattern' && isRoot(binding.init)) {
      for (const property of id.properties) {
        if (property.type === 'Property' && property.value === binding.name) {
          return getStaticPropertyName(property, sourceCode)
        }
      }
    }

    return undefined
  }

  return undefined

  function isRoot(candidate: ESTree.Node): boolean {
    const root = unwrapExpression(candidate)

    return (
      root.type === 'Identifier' &&
      roots.includes(root.name) &&
      isGlobalIdentifier(root, sourceCode, undefined, options)
    )
  }
}
