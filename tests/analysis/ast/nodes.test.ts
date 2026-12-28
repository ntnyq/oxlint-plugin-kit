import assert from 'node:assert/strict'
import type { ESTree } from '@oxlint/plugins'
import { expect, expectTypeOf, it } from 'vitest'
import {
  defineTypedRule,
  findAncestor,
  getExecutionOwner,
  isNodeOfType,
  unwrapExpression,
} from '../../../src'
import type { NodeOfType } from '../../../src'
import { isExpressionWrapper } from '../../../src/analysis/ast/nodes'
import { run } from '../../../src/tester/vitest'

function matchesNode(
  node: ESTree.Node,
  type: 'Identifier' | 'Literal',
): boolean {
  if (isNodeOfType(node, type)) {
    expectTypeOf(node).toEqualTypeOf<ESTree.Node>()

    return true
  }

  expectTypeOf(node).toEqualTypeOf<ESTree.Node>()

  return false
}

run({
  name: 'is-node-of-type-with-a-dynamic-discriminant',
  rule: defineTypedRule({
    create() {
      return {
        Program(node) {
          assert.equal(matchesNode(node, 'Identifier'), false)
          expectTypeOf(unwrapExpression(node)).toEqualTypeOf<ESTree.Program>()
        },
        ExpressionStatement({ expression }) {
          assert.equal(matchesNode(expression, 'Identifier'), true)
          assert(isNodeOfType(expression, 'Identifier'))
          expectTypeOf(expression.type).toEqualTypeOf<'Identifier'>()
        },
      }
    },
  }),
  valid: ['const value = 1; value;'],
  invalid: [],
})

run({
  name: 'unwrap-plain-expressions',
  rule: defineTypedRule({
    create() {
      return {
        ExpressionStatement({ expression }) {
          assert.equal(unwrapExpression(expression), expression)
        },
      }
    },
  }),
  valid: [
    'false && work();',
    'true ? 2 : work();',
    '1 + 2;',
    'object.name;',
    '[1, , () => work()];',
    '({ [key]: 1 });',
  ],
  invalid: [],
})

it('rejects an absent node', () => {
  expect(isNodeOfType(undefined, 'Program')).toBe(false)
  expect(isNodeOfType(null, 'Program')).toBe(false)
})

run({
  name: 'find-ancestor',
  rule: defineTypedRule({
    create() {
      return {
        ReturnStatement(node) {
          const declaration = findAncestor(node, 'FunctionDeclaration')

          expectTypeOf(declaration).toEqualTypeOf<
            NodeOfType<'FunctionDeclaration'> | undefined
          >()
          assert.equal(declaration?.id?.name, 'inner')
          assert.equal(findAncestor(node, 'ReturnStatement'), undefined)
        },
        Program(node) {
          assert.equal(getExecutionOwner(node), node)
          assert.equal(findAncestor(node, 'Program'), undefined)
        },
      }
    },
  }),
  valid: ['function outer() { function inner() { if (true) return 1; } }'],
  invalid: [],
})

run({
  name: 'unwrap-expression',
  rule: defineTypedRule({
    create({ settings }) {
      return {
        ExpressionStatement({ expression }) {
          const inner = unwrapExpression(expression)

          assert.equal(isExpressionWrapper(expression), !settings['unchanged'])
          assert.equal(inner.type, settings['type'])
          assert.equal(inner === expression, settings['unchanged'])
        },
      }
    },
  }),
  config: { languageOptions: { parserOptions: { lang: 'ts' } } },
  valid: [
    {
      code: '((42 as number) satisfies number)!;',
      settings: { type: 'Literal', unchanged: false },
    },
    {
      code: '<number>42;',
      settings: { type: 'Literal', unchanged: false },
    },
    {
      code: 'factory<number>;',
      settings: { type: 'Identifier', unchanged: false },
    },
    {
      code: 'void 0;',
      settings: { type: 'UnaryExpression', unchanged: true },
    },
    {
      code: 'object?.name;',
      settings: { type: 'ChainExpression', unchanged: true },
    },
  ],
  invalid: [],
})
