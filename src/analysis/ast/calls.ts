import type { ESTree, SourceCode } from '@oxlint/plugins'
import { getStaticPropertyName } from '../property-name'
import { unwrapExpression } from './nodes'

/**
 * A directly called member with its original receiver and static public name.
 */
export interface MemberCall {
  /**
   * The unwrapped member access, including its optional access flag.
   */
  callee: ESTree.MemberExpression

  /**
   * The original receiver expression, including any wrappers.
   */
  object: ESTree.MemberExpression['object']

  /**
   * The public property name after resolving any computed key.
   */
  name: string
}

/**
 * Resolves a direct member call, preserving optional access and receiver syntax.
 * Pass scope access to resolve constant keys in computed members.
 *
 * @param node - The call whose callee to inspect.
 * @param [sourceCode] - Scope access for resolving constants in computed keys.
 * @returns The member and receiver, or `undefined` for a non-member callee,
 *   a private name, or an unknown key.
 *
 * @example
 * ```typescript
 * import { getMemberCall } from 'oxlint-plugin-kit'
 *
 * // Inside a CallExpression visitor for controller?.abort().
 * const call = getMemberCall(node)
 * call?.name // 'abort'
 * call?.callee.optional // true
 * node.optional // false
 * ```
 */
export function getMemberCall(
  node: ESTree.CallExpression,
  sourceCode?: Pick<SourceCode, 'getScope'>,
): MemberCall | undefined {
  const callee = unwrapExpression(node.callee, { unwrapChain: true })

  if (callee.type !== 'MemberExpression') {
    return undefined
  }

  const name = getStaticPropertyName(callee, sourceCode)

  if (name === undefined) {
    return undefined
  }

  return {
    callee,
    object: callee.object,
    name,
  }
}
