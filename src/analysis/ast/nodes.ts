import type { ESTree } from '@oxlint/plugins'
import type { SingleStringLiteral } from '../../shared/types'
import type { NodeOfType, NodeType } from './types'

/**
 * Checks the type of a node and narrows its AST shape for a literal type.
 *
 * @template Type - The node discriminant to match.
 * @param node - The AST node to check, which may be absent.
 * @param type - The expected value of the node's `type` property.
 * @returns Whether the node exists and its discriminant matches `type`.
 *
 * @example
 * ```typescript
 * import { isNodeOfType } from 'oxlint-plugin-kit'
 *
 * // Inside a VariableDeclarator visitor.
 * if (isNodeOfType(node.init, 'Identifier')) {
 *   const initializerName = node.init.name
 * }
 * ```
 */
export function isNodeOfType<Type extends NodeType>(
  node: ESTree.Node | null | undefined,
  type: Type & SingleStringLiteral<Type>,
): node is NodeOfType<Type>

/**
 * Compares a node type with a dynamically selected discriminant.
 *
 * @param node - The AST node to check, which may be absent.
 * @param type - The node type selected at runtime.
 * @returns Whether the node exists and has the requested type.
 *
 * @example
 * ```typescript
 * import type { ESTree } from '@oxlint/plugins'
 * import { isNodeOfType } from 'oxlint-plugin-kit'
 * import type { NodeType } from 'oxlint-plugin-kit'
 *
 * function matches(node: ESTree.Node, expected: NodeType): boolean {
 *   return isNodeOfType(node, expected)
 * }
 *
 * // Inside an ExpressionStatement visitor for value.
 * matches(node.expression, 'Identifier') // true
 * ```
 */
export function isNodeOfType(
  node: ESTree.Node | null | undefined,
  type: NodeType,
): boolean

/**
 * Compares the node's discriminant with the requested type.
 *
 * @param node - The AST node to check, which may be absent.
 * @param type - The discriminant to compare against.
 * @returns Whether the node exists and has the requested discriminant.
 *
 * @example
 * ```typescript
 * import { isNodeOfType } from 'oxlint-plugin-kit'
 *
 * // Inside a VariableDeclarator visitor for let count.
 * isNodeOfType(node.init, 'Literal') // false
 * ```
 */
export function isNodeOfType(
  node: ESTree.Node | null | undefined,
  type: NodeType,
): boolean {
  return node?.type === type
}

/**
 * Finds the nearest ancestor with the requested node type.
 *
 * @template Type - The node discriminant to match.
 * @param node - The AST node whose parents to search.
 * @param type - The expected ancestor discriminant.
 * @returns The nearest matching parent, or `undefined` at the root.
 *
 * @example
 * ```typescript
 * import { findAncestor } from 'oxlint-plugin-kit'
 *
 * // Inside a ReturnStatement visitor for async () => { return 1 }.
 * const arrow = findAncestor(node, 'ArrowFunctionExpression')
 * arrow?.async // true
 * ```
 */
export function findAncestor<Type extends NodeType>(
  node: ESTree.Node,
  type: Type,
): NodeOfType<Type> | undefined

/**
 * Walks the parent chain from the immediate parent toward the root.
 *
 * @param node - The node whose parents to inspect.
 * @param type - The discriminant to match.
 * @returns The closest matching parent, or `undefined` if none matches.
 *
 * @example
 * ```typescript
 * import { findAncestor } from 'oxlint-plugin-kit'
 *
 * // Inside a CallExpression visitor for a top-level start() statement.
 * findAncestor(node, 'FunctionDeclaration') // undefined
 * ```
 */
export function findAncestor(
  node: ESTree.Node,
  type: NodeType,
): ESTree.Node | undefined {
  for (let parent = node.parent; parent; parent = parent.parent) {
    if (isNodeOfType(parent, type)) {
      return parent
    }
  }

  return undefined
}

/**
 * Parenthesized expressions and TypeScript wrappers with an inner expression.
 */
type ExpressionWrapper = NodeOfType<
  | 'ParenthesizedExpression'
  | 'TSAsExpression'
  | 'TSInstantiationExpression'
  | 'TSNonNullExpression'
  | 'TSSatisfiesExpression'
  | 'TSTypeAssertion'
>

/**
 * Expression types that can remain after unwrapping, including optional chains.
 */
type UnwrappedExpression = Exclude<ESTree.Expression, ExpressionWrapper>

/**
 * Checks whether a node wraps an expression in parentheses or TypeScript syntax.
 *
 * @param node - The AST node to check.
 * @returns Whether the node is a wrapper supported by `unwrapExpression`.
 *
 * @example
 * ```typescript
 * import { isExpressionWrapper } from './nodes'
 *
 * // Inside an ExpressionStatement visitor for value as string.
 * isExpressionWrapper(node.expression) // true
 * ```
 */
export function isExpressionWrapper(
  node: ESTree.Node,
): node is ExpressionWrapper {
  return (
    node.type === 'ParenthesizedExpression'
    || node.type === 'TSAsExpression'
    || node.type === 'TSInstantiationExpression'
    || node.type === 'TSNonNullExpression'
    || node.type === 'TSSatisfiesExpression'
    || node.type === 'TSTypeAssertion'
  )
}

/**
 * Removes parentheses and TypeScript expression wrappers, preserving optional chains by default.
 *
 * @template Node - The input node type, preserved for nodes without wrappers.
 * @param node - The AST node to unwrap.
 * @param [options] - Omit `unwrapChain` or set it to `false` to retain chains.
 * @returns The innermost node after removing supported wrappers.
 *
 * @example
 * ```typescript
 * import { unwrapExpression } from 'oxlint-plugin-kit'
 *
 * // Inside an ExpressionStatement visitor for (value as string)!.
 * const expression = unwrapExpression(node.expression)
 * expression.type // 'Identifier'
 * ```
 */
export function unwrapExpression<Node extends ESTree.Node>(
  node: Node,
  options?: { unwrapChain?: false },
): Node extends ExpressionWrapper ? UnwrappedExpression : Node

/**
 * Removes chain wrappers while retaining the optional flags on inner nodes.
 *
 * @template Node - The input node type, preserved for nodes without wrappers.
 * @param node - The AST node to unwrap.
 * @param options - Set `unwrapChain` to `true` to remove chain wrappers.
 * @returns The innermost node after removing all supported wrappers.
 *
 * @example
 * ```typescript
 * import { unwrapExpression } from 'oxlint-plugin-kit'
 *
 * // Inside an ExpressionStatement visitor for user?.name.
 * unwrapExpression(node.expression, { unwrapChain: true }).type // 'MemberExpression'
 * ```
 */
export function unwrapExpression<Node extends ESTree.Node>(
  node: Node,
  options: { unwrapChain: true },
): Node extends ExpressionWrapper | ESTree.ChainExpression
  ? Exclude<UnwrappedExpression, ESTree.ChainExpression>
  : Node

/**
 * Accepts a runtime option whose value is unknown at compile time.
 *
 * @template Node - The input node type, preserved for nodes without wrappers.
 * @param node - The AST node to unwrap.
 * @param [options] - Remove chain wrappers only when `unwrapChain` is true.
 * @returns The inner node, retaining the chain wrapper by default.
 *
 * @example
 * ```typescript
 * import { unwrapExpression } from 'oxlint-plugin-kit'
 *
 * // Inside an ExpressionStatement visitor for user?.name.
 * const target = (unwrapChain: boolean) =>
 *   unwrapExpression(node.expression, { unwrapChain })
 * target(false).type // 'ChainExpression'
 * target(true).type // 'MemberExpression'
 * ```
 */
export function unwrapExpression<Node extends ESTree.Node>(
  node: Node,
  options?: { unwrapChain?: boolean },
): Node extends ExpressionWrapper | ESTree.ChainExpression
  ? UnwrappedExpression
  : Node

/**
 * Follows the inner expression of each supported wrapper.
 *
 * @param node - The AST node to start from.
 * @param [options] - Set `unwrapChain` to remove optional chain wrappers too.
 * @returns The first node outside the supported wrapper types.
 *
 * @example
 * ```typescript
 * import { unwrapExpression } from 'oxlint-plugin-kit'
 *
 * // Inside an ExpressionStatement visitor for (user?.name as string)!.
 * unwrapExpression(node.expression).type // 'ChainExpression'
 * unwrapExpression(node.expression, { unwrapChain: true }).type // 'MemberExpression'
 * ```
 */
export function unwrapExpression(
  node: ESTree.Node,
  options?: { unwrapChain?: boolean },
): ESTree.Node {
  let expression = node

  while (
    isExpressionWrapper(expression)
    || expression.type === 'ChainExpression'
  ) {
    if (expression.type === 'ChainExpression' && !options?.unwrapChain) {
      break
    }

    expression = expression.expression
  }

  return expression
}

/**
 * Find the program or function that owns a node’s execution.
 *
 * @param node - AST node whose execution context is needed.
 * @returns The nearest enclosing execution owner or the root reached by
 *   traversal.
 *
 * @example
 * ```typescript
 * import { getExecutionOwner } from 'oxlint-plugin-kit'
 *
 * // Inside a ReturnStatement visitor for () => { return 1 }.
 * getExecutionOwner(node).type // 'ArrowFunctionExpression'
 * ```
 */
export function getExecutionOwner(node: ESTree.Node): ESTree.Node {
  let current = node

  while (current.parent) {
    current = current.parent

    if (
      current.type === 'Program'
      || current.type === 'FunctionDeclaration'
      || current.type === 'FunctionExpression'
      || current.type === 'ArrowFunctionExpression'
    ) {
      return current
    }
  }

  return current
}
