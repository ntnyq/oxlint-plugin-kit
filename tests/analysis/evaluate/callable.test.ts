import assert from 'node:assert/strict'
import { defineTypedRule, isDefinitelyNonCallable } from '../../../src'
import { run } from '../../../src/tester/vitest'

run({
  name: 'definitely non-callable expressions',
  rule: defineTypedRule({
    create({ sourceCode, settings }) {
      return {
        ExpressionStatement({ expression }) {
          assert.equal(isDefinitelyNonCallable(expression), !!settings['plain'])
          assert.equal(
            isDefinitelyNonCallable(expression, sourceCode),
            !!settings['plain'] || !!settings['scoped'],
          )
        },
      }
    },
  }),
  valid: [
    {
      code: 'null; 0; /x/; false; 1n; (class {}); [fn]; ({call: fn});',
      settings: { plain: true },
    },
    {
      code: 'void f(); typeof fn; `hello ${name}`; 2 + 3;',
      settings: { plain: true },
    },
    { code: 'undefined;', settings: { scoped: true } },
    { code: 'const x = {}; const y = x; y;', settings: { scoped: true } },
    {
      code: 'const x = [] as const; x!',
      filename: 'value.ts',
      settings: { scoped: true },
    },
    'function f(undefined) { undefined; }',
    '(() => 1); (function(){}); fn; getHandler(); obj.method; new Factory();',
    'const obj = {}; obj.x = 1; obj;',
    'const f = () => 1; f;',
    'let x = 1; x;',
  ],
  invalid: [],
})
