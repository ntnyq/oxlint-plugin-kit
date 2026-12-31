import assert from 'node:assert/strict'
import type { ESTree } from '@oxlint/plugins'
import { expectTypeOf } from 'vitest'
import {
  defineTypedRule,
  getFunctionReturnExpression,
  isImmediatelyInvoked,
  isInsideDeferredFunction,
  findAncestor,
} from '../../../src'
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

run({
  name: 'immediate invocation',
  rule: defineTypedRule({
    create({ report }) {
      function check(node: ESTree.Node) {
        const invoked = isImmediatelyInvoked(node)

        expectTypeOf(invoked).toEqualTypeOf<boolean>()

        if (invoked) {
          report({ node, message: 'Invoked directly.' })
        }
      }

      return {
        ArrowFunctionExpression: check,
        FunctionExpression: check,
      }
    },
  }),
  valid: [
    'const read = () => value',
    'run(function () {})',
    'new Task(() => value)',
    '(() => value).call(null)',
    '(() => value).call`tag`',
    { code: '((() => value)?.apply!)(null, [])', filename: 'apply.ts' },
    '(() => value).apply(null, [])',
    '(0, () => value)()',
    'const f = () => value; f()',
  ],
  invalid: [
    { code: '(() => value)()', errors: 1 },
    { code: '(function () {})?.()', errors: 1 },
    { code: 'new (function () {})()', errors: 1 },
    { code: '((() => value) as Reader)!()', filename: 'call.ts', errors: 1 },
  ],
})

run({
  name: 'deferred functions within an exclusive boundary',
  rule: defineTypedRule({
    create({ report }) {
      return {
        Identifier(node) {
          if (node.name !== 'value') {
            return
          }

          const program = findAncestor(node, 'Program')

          assert.ok(program)
          const boundary = program.body[0] ?? program

          assert.equal(isInsideDeferredFunction(node, node), false)
          const deferred = isInsideDeferredFunction(node, boundary)

          expectTypeOf(deferred).toEqualTypeOf<boolean>()

          if (deferred) {
            report({ node, message: 'Deferred read.' })
          }
        },
      }
    },
  }),
  valid: [
    'function outer() { use(value) }',
    '{ (() => value)() }',
    '{ new (function () { use(value) })() }',
    '{ (function () { use(value) })() }',
    '{ run(() => value) }',
    '{ (() => value).call(null) }',
    { code: '{ ((() => value)?.call!)(null) }', filename: 'call.ts' },
    {
      code: '{ (((() => value)?.apply!) as Fn)(null, []) }',
      filename: 'apply.ts',
    },
    '{ (() => value).call`tag` }',
    '{ (() => value).apply`tag` }',
    "{ (0, () => value)['call']`tag` }",
    { code: '{ ((() => value)?.call!)`tag` }', filename: 'tag.ts' },
    '{ ((() => value)?.call)(null) }',
    '{ ((() => value)?.apply)(null, []) }',
    '{ (() => value).call?.(null) }',
    '{ (() => value)`tag` }',
    '{ (0, () => value)`tag` }',
    '{ (() => value).apply(null, []) }',
    "{ (0, () => value)['call'](null) }",
    '{ (0, () => value)() }',
    '{ (function* (x = value) {})() }',
    {
      code: 'class C { method(@dec(value) x: number) {} }',
      filename: 'method.ts',
    },
    {
      code: 'class C { constructor(@dec(value) public x: number) {} }',
      filename: 'ctor.ts',
    },
    { code: '{ run((() => value) satisfies Reader) }', filename: 'run.ts' },
  ],
  invalid: [
    { code: '{ const f = () => value }', errors: 1 },
    { code: '{ (function* () { yield value })() }', errors: 1 },
    { code: '{ (() => value).bind(null) }', errors: 1 },
    { code: '{ use((() => value).call) }', errors: 1 },
    { code: '{ (0, (() => value).call)(null) }', errors: 1 },
    { code: '{ (0, (() => value).apply)(null, []) }', errors: 1 },
    { code: '{ tag`${() => value}` }', errors: 1 },
    { code: '{ (0, (() => value).apply)`tag` }', errors: 1 },
    { code: '{ (() => value).bind`tag` }', errors: 1 },
    {
      code: '{ (0, (() => value)?.call!)(null) }',
      filename: 'detached.ts',
      errors: 1,
    },
    { code: '{ const f = () => (() => value).call`tag` }', errors: 1 },
    { code: '{ (() => value, other)() }', errors: 1 },
    { code: '{ const f = () => (() => value).call(null) }', errors: 1 },
    {
      code: 'const f = () => { class C { method(@dec(value) x: number) {} } }',
      filename: 'nested.ts',
      errors: 1,
    },
    {
      code: 'class C { method(@dec(x) y = value) {} }',
      filename: 'default.ts',
      errors: 1,
    },
    { code: '{ const f = () => (() => value)() }', errors: 1 },
    { code: '{ const f = () => run(() => value) }', errors: 1 },
    { code: '{ new Task(() => value) }', errors: 1 },
    { code: '{ const f = function (x = value) {} }', errors: 1 },
    { code: '{ function f(x = value) {} }', errors: 1 },
    { code: '{ function f() { use(value) } }', errors: 1 },
    { code: '{ const obj = { read() { return value } } }', errors: 1 },
  ],
})
