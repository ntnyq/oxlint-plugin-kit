import assert from 'node:assert/strict'
import { expectTypeOf } from 'vitest'
import type { MemberCall } from '../../../src'
import { defineTypedRule, getMemberCall } from '../../../src'
import { run } from '../../../src/tester/vitest'

run({
  name: 'direct member calls',
  rule: defineTypedRule({
    create({ sourceCode, settings }) {
      return {
        CallExpression(node) {
          const call = getMemberCall(node, sourceCode)

          expectTypeOf(call).toEqualTypeOf<MemberCall | undefined>()
          assert.equal(call?.name, settings['name'])
          assert.equal(
            getMemberCall(node)?.name,
            settings['scoped'] ? undefined : settings['name'],
          )

          if (call) {
            assert.equal(call.object, call.callee.object)
            assert.equal(
              sourceCode.getText(call.object),
              settings['receiver'] ?? 'obj',
            )
            assert.equal(call.callee.optional, !!settings['access'])
            assert.equal(node.optional, !!settings['call'])
          }
        },
      }
    },
  }),
  valid: [
    { code: 'obj.run()', settings: { name: 'run' } },
    { code: "obj['run']?.()", settings: { name: 'run', call: true } },
    { code: 'obj?.run()', settings: { name: 'run', access: true } },
    { code: '(obj?.run)()', settings: { name: 'run', access: true } },
    {
      code: "const key = 'run'; obj[key]()",
      settings: { name: 'run', scoped: true },
    },
    {
      code: '(obj!.run as Fn)()',
      filename: 'call.ts',
      settings: { name: 'run', receiver: 'obj!' },
    },
    { code: "obj['']()", settings: { name: '' } },
    'obj[key]()',
    'run()',
    '(0, obj.run)()',
    'class A { #run() {} test() { this.#run() } }',
  ],
  invalid: [],
})
