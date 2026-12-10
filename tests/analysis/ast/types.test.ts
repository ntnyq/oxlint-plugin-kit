import type { ESTree } from '@oxlint/plugins'
import { expectTypeOf, it } from 'vitest'
import type {
  LiteralOf,
  NodeOfType,
  NodeType,
} from '../../../src/analysis/ast/types'

it('narrows nodes by discriminant', () => {
  expectTypeOf<NodeType>().toEqualTypeOf<ESTree.Node['type']>()
  expectTypeOf<NodeOfType<'FunctionDeclaration'>>().toExtend<ESTree.Function>()
  expectTypeOf<
    NodeOfType<'FunctionDeclaration'>['type']
  >().toEqualTypeOf<'FunctionDeclaration'>()
  expectTypeOf<
    NodeOfType<'ClassDeclaration' | 'ClassExpression'>['type']
  >().toEqualTypeOf<'ClassDeclaration' | 'ClassExpression'>()
})

it('narrows literals by value type', () => {
  expectTypeOf<LiteralOf<string>>().toEqualTypeOf<ESTree.StringLiteral>()
  expectTypeOf<LiteralOf<null>>().toEqualTypeOf<ESTree.NullLiteral>()
  expectTypeOf<LiteralOf<RegExp>>().toEqualTypeOf<ESTree.RegExpLiteral>()
  expectTypeOf<LiteralOf<null | RegExp>>().toEqualTypeOf<
    ESTree.NullLiteral | ESTree.RegExpLiteral
  >()
  expectTypeOf<LiteralOf<1n>['value']>().toEqualTypeOf<1n>()
  expectTypeOf<LiteralOf<boolean | number>>().toEqualTypeOf<
    ESTree.BooleanLiteral | ESTree.NumericLiteral
  >()
  expectTypeOf<LiteralOf<'theme'>['value']>().toEqualTypeOf<'theme'>()
})
