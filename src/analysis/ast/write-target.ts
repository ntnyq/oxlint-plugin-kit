import type { ESTree } from '@oxlint/plugins'
import { isExpressionWrapper } from './nodes'

/**
 * Detect mutation of a member through assignment, update or deletion.
 *
 * @param node - Member expression whose use is being checked.
 * @returns Whether the member is written to or deleted.
 *
 * @example
 * ```typescript
 * import { isWriteTarget } from 'oxlint-plugin-kit'
 *
 * // Inside a MemberExpression visitor for state.count++.
 * isWriteTarget(node) // true
 * ```
 */
export function isWriteTarget(node: ESTree.MemberExpression): boolean {
  let current: ESTree.Node = node

  while (current.parent) {
    const { parent }: ESTree.Node = current

    switch (parent.type) {
      case 'AssignmentExpression':
      case 'ForInStatement':
      case 'ForOfStatement': {
        return parent.left === current
      }
      case 'UpdateExpression': {
        return parent.argument === current
      }
      case 'UnaryExpression': {
        return parent.operator === 'delete' && parent.argument === current
      }
      case 'Property': {
        if (
          parent.value !== current ||
          parent.parent.type !== 'ObjectPattern'
        ) {
          return false
        }

        break
      }
      case 'AssignmentPattern': {
        if (parent.left !== current) {
          return false
        }

        break
      }
      case 'RestElement':
      case 'ArrayPattern':
      case 'ObjectPattern': {
        break
      }
      default: {
        if (!isExpressionWrapper(parent) && parent.type !== 'ChainExpression') {
          return false
        }
      }
    }

    current = parent
  }

  return false
}
