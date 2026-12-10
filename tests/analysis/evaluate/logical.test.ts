import assert from 'node:assert/strict'
import type { ESTree } from '@oxlint/plugins'
import { defineTypedRule } from '../../../src'
import { evaluate } from '../../../src/analysis/evaluate/expression'
import { getLogicalValue } from '../../../src/analysis/evaluate/logical'
import { run } from '../../../src/tester/vitest'

run({
  name: 'logical-values',
  rule: defineTypedRule({
    create({ settings }) {
      return {
        LogicalExpression(node) {
          const operands: ESTree.Expression[] = []
          const value = getLogicalValue(node, operand => {
            operands.push(operand)

            return evaluate(operand)
          })
          const expected = settings['expectKnownUndefined']
            ? { value: undefined }
            : settings['expected']

          assert.deepEqual(value, expected)
          assert.deepEqual(
            operands,
            settings['evaluateRight'] ? [node.left, node.right] : [node.left],
          )
        },
      }
    },
  }),
  valid: [
    { code: 'false && work();', settings: { expected: { value: false } } },
    { code: '"" && work();', settings: { expected: { value: '' } } },
    {
      code: '(void 0) && work();',
      settings: { expectKnownUndefined: true },
    },
    {
      code: 'true && 3;',
      settings: { expected: { value: 3 }, evaluateRight: true },
    },
    {
      code: 'true && (void 0);',
      settings: { expectKnownUndefined: true, evaluateRight: true },
    },
    { code: '1 || work();', settings: { expected: { value: 1 } } },
    {
      code: '0 || 3;',
      settings: { expected: { value: 3 }, evaluateRight: true },
    },
    {
      code: '0n || 3;',
      settings: { expected: { value: 3 }, evaluateRight: true },
    },
    {
      code: '(0 / 0) || 3;',
      settings: { expected: { value: 3 }, evaluateRight: true },
    },
    { code: '0 ?? work();', settings: { expected: { value: 0 } } },
    { code: 'false ?? work();', settings: { expected: { value: false } } },
    { code: '"" ?? work();', settings: { expected: { value: '' } } },
    {
      code: 'null ?? 3;',
      settings: { expected: { value: 3 }, evaluateRight: true },
    },
    {
      code: '(void 0) ?? false;',
      settings: { expected: { value: false }, evaluateRight: true },
    },
    'work() && 3;',
    'work() || 3;',
    'work() ?? 3;',
    { code: 'true && work();', settings: { evaluateRight: true } },
    { code: '"" || work();', settings: { evaluateRight: true } },
    { code: 'null ?? work();', settings: { evaluateRight: true } },
  ],
  invalid: [],
})
