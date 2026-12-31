import type { ESTree } from '@oxlint/plugins'

/**
 * Splits an ordered list of nodes into contiguous, nonempty groups.
 *
 * @template Node - The original node type retained in each group.
 * @param nodes - Nodes in traversal order. The input is left unchanged.
 * @param shouldSplit - Return true to start a group before the current node.
 *   The index is its zero-based position in the input, starting at one.
 * @returns Groups in input order, or an empty array for empty input.
 *
 * @example
 * ```typescript
 * import { getLinesBetween, partitionNodes } from 'oxlint-plugin-kit'
 *
 * // Inside a Program visitor, group statements separated by blank lines.
 * const groups = partitionNodes(node.body, (left, right) =>
 *   getLinesBetween(left, right, context.sourceCode) > 0,
 * )
 * ```
 */
export function partitionNodes<Node extends ESTree.Node>(
  nodes: readonly Node[],
  shouldSplit: (previous: Node, current: Node, index: number) => boolean,
): Node[][] {
  const groups: Node[][] = []
  let group: Node[] | undefined

  for (const [index, current] of nodes.entries()) {
    if (!group || shouldSplit(nodes[index - 1]!, current, index)) {
      group = []
      groups.push(group)
    }

    group.push(current)
  }

  return groups
}
