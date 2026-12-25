import assert from 'node:assert/strict'
import { defineTypedRule, getStaticString } from '../../../src'
import { run } from '../../../src/tester/vitest'

run({
  name: 'static strings',
  rule: defineTypedRule({
    create({ sourceCode, settings }) {
      return {
        ExpressionStatement({ expression }) {
          assert.equal(getStaticString(expression), settings['plain'])
          assert.equal(
            getStaticString(expression, sourceCode),
            settings['scoped'] ?? settings['plain'],
          )
        },
      }
    },
  }),
  valid: [
    { code: "('');", settings: { plain: '' } },
    { code: 'const x = 2; `a${x}`;', settings: { scoped: 'a2' } },
    '42; null; unknown;',
  ],
  invalid: [],
})
