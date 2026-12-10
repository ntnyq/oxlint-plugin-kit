import type { ESTree } from '@oxlint/plugins'

/**
 * The node discriminants in Oxlint's ESTree AST.
 */
export type NodeType = ESTree.Node['type']

/**
 * Keeps node variants whose discriminant overlaps the requested type and
 * narrows each retained variant to that overlap.
 *
 * @template Node - The AST node union to filter.
 * @template Type - The discriminant or union of discriminants to keep.
 */
type NarrowNode<
  Node extends ESTree.Node,
  Type extends NodeType,
> = Node extends unknown
  ? [Node['type'] & Type] extends [never]
    ? never
    : Node & { type: Node['type'] & Type }
  : never

/**
 * AST nodes matching the given discriminant, including nodes with shared
 * interfaces.
 *
 * @template Type - The value or values of the AST node's `type` property.
 */
export type NodeOfType<Type extends NodeType> = NarrowNode<ESTree.Node, Type>

/**
 * The literal nodes and their value types in Oxlint's AST.
 */
type LiteralNode = Extract<ESTree.Node, { type: 'Literal' }>

/**
 * The primitive values produced by literal nodes.
 */
type PrimitiveLiteralValue = Exclude<LiteralNode['value'], RegExp>

/**
 * Selects the literal node shapes that represent the requested value type. A
 * regular expression literal can carry a null value when parsing cannot produce
 * a RegExp, so its node kind is selected via RegExp.
 *
 * @template Node - The literal node variants to narrow.
 * @template Value - The value type to match.
 */
type NarrowLiteral<
  Node extends LiteralNode,
  Value,
> = Node extends ESTree.RegExpLiteral
  ? RegExp extends Value
    ? Node
    : never
  : [Node['value']] extends [Value]
    ? Node
    : [Node['value'] & Extract<Value, PrimitiveLiteralValue>] extends [never]
      ? never
      : Node & { value: Node['value'] & Extract<Value, PrimitiveLiteralValue> }

/**
 * Literal nodes that represent the requested value type. Select `RegExp` for
 * regular expression literals and `null` for the null literal.
 *
 * @example
 *   Select string literals or a union of literal value types.
 *   ```typescript
 *   import type { LiteralOf } from 'oxlint-plugin-kit'
 *
 *   type StringLiteral = LiteralOf<string>
 *   type BooleanOrNullLiteral = LiteralOf<boolean | null>
 *   ```
 *
 * @template Value - A literal value type or a union of value types.
 */
export type LiteralOf<Value extends LiteralNode['value']> = NarrowLiteral<
  LiteralNode,
  Value
>
