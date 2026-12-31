import assert from 'node:assert/strict'
import type { Fix, Fixer } from '@oxlint/plugins'
import { expect, expectTypeOf, it, vi } from 'vitest'
import { createSharedFix, defineTypedRule, mergeFixes } from '../../src'
import { run } from '../../src/tester/vitest'

it.each([null, undefined])(
  'caches a %s result independently for each group',
  result => {
    const compute = vi.fn<() => typeof result>(() => result)
    const first = createSharedFix(compute)
    const second = createSharedFix(compute)
    const fixer = {} as Fixer

    expect(compute).not.toHaveBeenCalled()
    expect(first(fixer)).toBe(result)
    expect(first(fixer)).toBe(result)
    expect(second(fixer)).toBe(result)
    expect(compute).toHaveBeenCalledTimes(2)
  },
)

it('retries after propagating the original error and reuses the same fix', () => {
  const error = new Error('failed')
  const fix: Fix = { range: [0, 1], text: 'x' }
  const compute = vi
    .fn<() => Fix>(() => fix)
    .mockImplementationOnce(() => {
      throw error
    })
  const shared = createSharedFix(compute)
  const fixer = {} as Fixer

  expectTypeOf(shared).toEqualTypeOf<(fixer: Fixer) => Fix>()
  assert.throws(
    () => shared(fixer),
    value => value === error,
  )
  expect(shared(fixer)).toBe(fix)
  expect(shared(fixer)).toBe(fix)
  expect(compute).toHaveBeenCalledTimes(2)
})

run({
  name: 'share a replacement across diagnostics in each call',
  rule: defineTypedRule({
    meta: { fixable: 'code', messages: { rename: 'Rename this argument.' } },
    createOnce(context) {
      return {
        CallExpression(node) {
          const args = node.arguments.filter(
            arg => arg.type === 'Identifier' && arg.name === 'old',
          )
          const fix = createSharedFix(fixer =>
            mergeFixes(
              context.sourceCode,
              args.map(arg => fixer.replaceText(arg, 'next')),
            ),
          )

          for (const arg of args) {
            context.report({ node: arg, messageId: 'rename', fix })
          }
        },
      }
    },
  }),
  valid: ['use(next, next)'],
  invalid: [
    {
      code: 'use(old, old); send(old)',
      errors: 3,
      output: 'use(next, next); send(next)',
    },
    {
      code: 'use<T>(old, old)',
      filename: 'args.ts',
      errors: 2,
      output: 'use<T>(next, next)',
    },
  ],
})
