import assert from 'node:assert/strict'
import type { SourceCode } from '@oxlint/plugins'
import {
  defineTypedRule,
  getStaticValue,
  hasSideEffect,
  isNodeOfType,
} from '../../../src'
import { MAX_EVALUATION_DEPTH } from '../../../src/analysis/evaluate/limits'
import { run } from '../../../src/tester/vitest'

const atDepthLimit = '+ '.repeat(MAX_EVALUATION_DEPTH - 1)

run({
  name: 'deeply nested expressions',
  rule: defineTypedRule({
    create({ settings, sourceCode }) {
      return {
        ExpressionStatement({ expression }) {
          const expected = settings['safe'] ? { value: 1 } : undefined

          assert.deepEqual(getStaticValue(expression), expected)
          assert.deepEqual(getStaticValue(expression, sourceCode), expected)
          assert.equal(hasSideEffect(expression), !settings['safe'])
        },
      }
    },
  }),
  valid: [
    {
      name: 'evaluates a literal at the depth limit',
      code: `${atDepthLimit}1`,
      settings: { safe: true },
    },
    {
      name: 'counts const initializers toward the depth limit',
      code: `const value = 1; ${atDepthLimit}value`,
    },
    {
      name: 'counts array nesting before evaluating a primitive',
      code: `[${atDepthLimit}1]`,
    },
    {
      name: 'stops before nested template substitutions exhaust the stack',
      code: '`${'.repeat(1500) + '1' + '}`'.repeat(1500),
    },
    {
      name: 'limits nested object and array checks',
      code: '[{a:'.repeat(500) + '1' + '}]'.repeat(500),
    },
  ],
  invalid: [],
})

run({
  name: 'static value as an array callback',
  rule: defineTypedRule({
    create() {
      return {
        ArrayExpression(node) {
          const members = node.elements.filter(element =>
            isNodeOfType(element, 'MemberExpression'),
          )
          const keys = members.flatMap(member =>
            member.computed ? [member.property] : [],
          )

          assert.deepEqual(keys.map(getStaticValue), [
            { value: 'first' },
            undefined,
          ])
        },
      }
    },
  }),
  valid: ["const key = 'second'; [object['first'], object[key]]"],
  invalid: [],
})

run({
  name: 'static value with optional scope access',
  rule: defineTypedRule({
    create({ sourceCode }) {
      const scoped: unknown[] = []
      const unscoped: unknown[] = []
      const scopeAccess: Pick<SourceCode, 'getScope'> = {
        getScope: node => sourceCode.getScope(node),
      }

      return {
        ExpressionStatement({ expression }) {
          scoped.push(getStaticValue(expression, scopeAccess))
          unscoped.push(getStaticValue(expression, undefined))
        },
        'Program:exit'() {
          assert.deepEqual(scoped, [
            { value: undefined },
            undefined,
            { value: undefined },
          ])
          assert.deepEqual(unscoped, [
            undefined,
            undefined,
            { value: undefined },
          ])
        },
      }
    },
  }),
  valid: ['const known = void 0; known; unknown; void 0;'],
  invalid: [],
})
