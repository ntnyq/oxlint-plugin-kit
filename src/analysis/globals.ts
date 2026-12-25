import type { ESTree, SourceCode } from '@oxlint/plugins'
import { unwrapExpression } from './ast/nodes'
import { MAX_EVALUATION_DEPTH } from './evaluate/limits'
import { getStaticPropertyName } from './property-name'
import { getLocalConstDefinition } from './resolve'
import { findReference } from './scope'

/** Controls which global objects and unresolved references are accepted. */
export interface GlobalNameOptions {
  globalObjects?: readonly string[]
  allowUnresolved?: boolean
}

/** Checks a direct global reference, excluding local declarations and property names. */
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

/** Resolves global references, static global object members and local const aliases. */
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
