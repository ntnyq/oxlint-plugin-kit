import type { ESTree, SourceCode } from '@oxlint/plugins'
import type { NodeOfType } from './ast/types'
import { getStaticValue } from './evaluate/static-value'

/**
 * AST nodes that declare, destructure, or access a property.
 */
type PropertyNode =
  | ESTree.MemberExpression
  | NodeOfType<'Property'>
  | ESTree.AccessorProperty
  | ESTree.MethodDefinition
  | ESTree.PropertyDefinition

/**
 * Gets a public property name, optionally resolving consts in computed keys.
 *
 * @param node - A member expression, object property, or class member.
 * @param sourceCode - The current file's source code, or `undefined` to
 *   evaluate computed keys without resolving bindings.
 * @returns The property name as a string, or `undefined` for private names
 *   and keys that cannot be resolved statically.
 *
 * @example
 * ```typescript
 * import { getStaticPropertyName } from 'oxlint-plugin-kit'
 *
 * // Inside a MemberExpression visitor for settings[key], after const key = 'theme'.
 * getStaticPropertyName(node, context.sourceCode) // 'theme'
 * ```
 */
export function getStaticPropertyName(
  node: PropertyNode,
  sourceCode: Pick<SourceCode, 'getScope'> | undefined,
): string | undefined

/**
 * Resolves property names that can be read without scope information.
 *
 * @param node - A member expression, object property, or class member.
 * @returns The public property name coerced to a string, or `undefined` for
 *   private or unknown keys. A known `undefined` key becomes the string `'undefined'`.
 *
 * @example
 * ```typescript
 * import { getStaticPropertyName } from 'oxlint-plugin-kit'
 *
 * // Inside a MemberExpression visitor for settings[void 0].
 * getStaticPropertyName(node) // 'undefined'
 * ```
 */
export function getStaticPropertyName(node: PropertyNode): string | undefined

/**
 * Reads a bare identifier key directly and evaluates other public keys.
 *
 * @param node - The property access or declaration whose key to inspect.
 * @param [sourceCode] - Scope access for resolving identifiers in computed keys.
 * @returns The string form of the key, or `undefined` when it is private or unknown.
 *
 * @example
 * ```typescript
 * import { getStaticPropertyName } from 'oxlint-plugin-kit'
 *
 * // Inside a MemberExpression visitor for settings['font' + 'Size'].
 * getStaticPropertyName(node) // 'fontSize'
 * ```
 */
export function getStaticPropertyName(
  node: PropertyNode,
  sourceCode: Pick<SourceCode, 'getScope'> | undefined = undefined,
): string | undefined {
  const key = node.type === 'MemberExpression' ? node.property : node.key

  if (key.type === 'PrivateIdentifier') {
    return undefined
  }

  if (!node.computed && key.type === 'Identifier') {
    return key.name
  }

  const result = getStaticValue(key, sourceCode)

  return result && String(result.value)
}
