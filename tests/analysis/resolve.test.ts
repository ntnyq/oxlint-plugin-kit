import assert from 'node:assert/strict'
import { expectTypeOf } from 'vitest'
import {
  defineTypedRule,
  getConstInitializer,
  getExecutionOwner,
  resolveExpression,
  findReference,
  isConstDefinition,
} from '../../src'
import { run } from '../../src/tester/vitest'

run({
  name: 'local const resolution',
  rule: defineTypedRule({
    create({ sourceCode, settings }) {
      return {
        ExpressionStatement({ expression }) {
          if (expression.type !== 'Identifier') {
            return
          }

          const definition = findReference(sourceCode, expression)?.resolved
            ?.defs[0]

          assert.equal(isConstDefinition(definition), !settings['mutable'])

          if (isConstDefinition(definition)) {
            expectTypeOf(definition.parent.kind).toEqualTypeOf<'const'>()
          }

          assert.equal(
            getExecutionOwner(expression).type,
            settings['owner'] ?? 'Program',
          )
          assert.equal(
            getConstInitializer(expression, sourceCode)?.type,
            settings['init'],
          )
          assert.equal(
            resolveExpression(expression, sourceCode).type,
            settings['result'] ?? 'Identifier',
          )
        },
      }
    },
  }),
  valid: [
    {
      code: 'const o = {}; const a = o; a;',
      settings: { init: 'Identifier', result: 'ObjectExpression' },
    },
    {
      code: 'const x = "a" as const; x; x;',
      filename: 'const.ts',
      settings: { init: 'Literal', result: 'Literal' },
    },
    { code: 'let x = 1; x;', settings: { mutable: true } },
    {
      code: 'const x = {}; function f(){ x; }',
      settings: { owner: 'FunctionDeclaration' },
    },
    {
      code: 'const f = () => { const x = []; x; }',
      settings: {
        owner: 'ArrowFunctionExpression',
        init: 'ArrayExpression',
        result: 'ArrayExpression',
      },
    },
    'x; const x = 1;',
    'switch (k) { case 1: const x = {}; break; case 2: x; }',
    'const x = {}; x.a = 1; x;',
    'const x = 1; x; x = 2;',
    'export const x = {}; x;',
    'const { x } = obj; x;',
  ],
  invalid: [],
})
