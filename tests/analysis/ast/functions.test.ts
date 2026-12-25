import assert from 'node:assert/strict'
import type { ESTree } from '@oxlint/plugins'
import { expectTypeOf } from 'vitest'
import { defineTypedRule, getFunctionReturnExpression } from '../../../src'
import { run } from '../../../src/tester/vitest'

run({
  name: 'simple function return expressions',
  rule: defineTypedRule({
    create({ sourceCode, settings }) {
      function check(node: ESTree.Function | ESTree.ArrowFunctionExpression) {
        const result = getFunctionReturnExpression(node)

        expectTypeOf(result).toEqualTypeOf<ESTree.Expression | undefined>()
        assert.equal(result && sourceCode.getText(result), settings['result'])
      }

      return {
        ArrowFunctionExpression: check,
        FunctionExpression: check,
        FunctionDeclaration: check,
        TSDeclareFunction: check,
      }
    },
  }),
  valid: [
    {
      code: 'const f = () => ({ ok: true })',
      settings: { result: '{ ok: true }' },
    },
    { code: 'const f = function () { return x }', settings: { result: 'x' } },
    {
      code: "function f(){ 'use strict'; const x = 1; return x + 1 }",
      settings: { result: 'x + 1' },
    },
    {
      code: 'async function f(){ return await load() }',
      settings: { result: 'await load()' },
    },
    { code: 'function* f(){ return 1 }', settings: { result: '1' } },
    {
      code: 'const f = () => x as string',
      filename: 'return.ts',
      settings: { result: 'x as string' },
    },
    { code: 'declare function f(): number', filename: 'declare.ts' },
    'function f() {}',
    'function f() { return }',
    'function f() { if (ok) return a; return b }',
    'function f() { let x = 1; return x }',
    'function f() { log(); return x }',
    'function f() { return 1; return 2 }',
  ],
  invalid: [],
})
