import type { ESTree, SourceCode } from '@oxlint/plugins'
import { getStaticPropertyName } from '../property-name'
import { unwrapExpression } from './nodes'

/** A directly called member with its original receiver and static public name. */
export interface MemberCall {
  callee: ESTree.MemberExpression
  object: ESTree.MemberExpression['object']
  name: string
}

/**
 * Resolves a direct member call, preserving optional access and receiver syntax.
 * Pass scope access to resolve constant keys in computed members.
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
