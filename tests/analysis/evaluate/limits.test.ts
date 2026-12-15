import assert from 'node:assert/strict'
import { expect, it } from 'vitest'
import { defineTypedRule } from '../../../src'
import {
  evaluateWithinLimits,
  MAX_SCOPED_STEPS,
  MAX_SCOPED_STRING_LENGTH,
} from '../../../src/analysis/evaluate/limits'
import { run } from '../../../src/tester/vitest'

it('defines the default step budget and maximum string length', () => {
  expect(MAX_SCOPED_STEPS).toBe(1024)
  expect(MAX_SCOPED_STRING_LENGTH).toBe(1_000_000)
})

function resolveIdentifier(): undefined {
  return undefined
}

run({
  name: 'evaluation-limits',
  rule: defineTypedRule({
    create() {
      return {
        ExpressionStatement({ expression }) {
          const evaluation = { remaining: 1, resolveIdentifier }
          const result = evaluateWithinLimits(
            expression,
            evaluation,
            (node, state) => {
              assert.equal(node, expression)
              assert.equal(state, evaluation)
              assert.equal(state.remaining, 0)

              return {
                value: undefined,
              }
            },
          )

          assert.deepEqual(result, { value: undefined })
          assert.equal(
            evaluateWithinLimits(expression, evaluation, () => {
              assert.fail(
                'An exhausted evaluation must not visit another expression',
              )
            }),
            undefined,
          )

          const longestString = '😀'.repeat(MAX_SCOPED_STRING_LENGTH / 2)
          const bigintLimit = 1n << 65_536n

          for (const value of [
            longestString,
            bigintLimit - 1n,
            1n - bigintLimit,
          ]) {
            assert.deepEqual(
              evaluateWithinLimits(
                expression,
                { remaining: 1, resolveIdentifier },
                () => ({
                  value,
                }),
              ),
              { value },
            )
          }

          for (const value of [
            longestString + 'a',
            bigintLimit,
            -bigintLimit,
          ]) {
            assert.equal(
              evaluateWithinLimits(
                expression,
                { remaining: 1, resolveIdentifier },
                () => ({
                  value,
                }),
              ),
              undefined,
            )
          }
        },
      }
    },
  }),
  valid: ['1;'],
  invalid: [],
})
