import assert from 'node:assert/strict'
import type { SourceCode } from '@oxlint/plugins'
import { defineTypedRule, getStaticValue, isNodeOfType } from '../../../src'
import { run } from '../../../src/tester/vitest'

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
