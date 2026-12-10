import assert from 'node:assert/strict'
import type { ESTree } from '@oxlint/plugins'
import { defineTypedRule } from '../../../src'
import { getConditionalValue } from '../../../src/analysis/evaluate/conditional'
import { evaluate } from '../../../src/analysis/evaluate/expression'
import { run } from '../../../src/tester/vitest'

run({
  name: 'conditional-values',
  rule: defineTypedRule({
    create({ settings }) {
      return {
        ConditionalExpression(node) {
          const operands: ESTree.Expression[] = []
          const value = getConditionalValue(node, operand => {
            operands.push(operand)

            return evaluate(operand)
          })
          const expected = settings['expectKnownUndefined']
            ? { value: undefined }
            : settings['expected']

          assert.deepEqual(value, expected)

          const expectedOperands = [node.test]
          const branch = settings['branch']

          if (branch === 'consequent' || branch === 'alternate') {
            expectedOperands.push(node[branch])
          }

          assert.deepEqual(operands, expectedOperands)
        },
      }
    },
  }),
  valid: [
    {
      code: 'true ? 0 : work();',
      settings: { branch: 'consequent', expected: { value: 0 } },
    },
    {
      code: '"0" ? 1 : work();',
      settings: { branch: 'consequent', expected: { value: 1 } },
    },
    ...['false', '""', '0n', '(0 / 0)', 'null', 'void 0'].map(condition => ({
      code: `${condition} ? work() : 2;`,
      settings: { branch: 'alternate', expected: { value: 2 } },
    })),
    'work() ? 1 : 1;',
    {
      code: 'true ? work() : 2;',
      settings: { branch: 'consequent' },
    },
    {
      code: 'false ? work() : void 0;',
      settings: { branch: 'alternate', expectKnownUndefined: true },
    },
  ],
  invalid: [],
})
