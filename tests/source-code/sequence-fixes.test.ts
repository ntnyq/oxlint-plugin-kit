import assert from 'node:assert/strict'
import { defineTypedRule, isPunctuator } from '../../src'
import { isUnsafeSequenceRemoval } from '../../src/source-code/sequence-fixes'
import { run } from '../../src/tester/vitest'

run({
  name: 'sequence removal with incomplete token information',
  rule: defineTypedRule({
    create({ sourceCode }) {
      return {
        SequenceExpression(node) {
          const [first] = node.expressions

          assert.ok(first)
          const comma = sourceCode.getTokenAfter(first)

          assert.ok(isPunctuator(comma, ','))
          assert.equal(
            isUnsafeSequenceRemoval(sourceCode, node, 0, first, comma),
            false,
          )
          assert.equal(
            isUnsafeSequenceRemoval(
              {
                getTokenBefore: sourceCode.getTokenBefore.bind(sourceCode),
                getTokenAfter: () => null,
              },
              node,
              0,
              first,
              comma,
            ),
            true,
          )
        },
      }
    },
  }),
  valid: ['first, second;'],
  invalid: [],
})
