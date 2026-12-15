import type { Rule } from '@oxlint/plugins'
import { RuleTester } from 'oxlint/plugins-dev'
import { expect, expectTypeOf, it, vi } from 'vitest'
import { defineTypedRule } from '../../src'
import type {
  RunOptions as TesterRunOptions,
  TestCases as TesterTestCases,
} from '../../src/tester/types'
import { run, runClassic } from '../../src/tester/vitest'
import type { RunOptions, TestCases } from '../../src/tester/vitest'

const originalDescribe = RuleTester.describe
const originalIt = RuleTester.it

interface DebuggerOptions {
  enabled: boolean
}

const defineDebuggerRule = defineTypedRule<readonly [DebuggerOptions]>()
const debuggerRule = defineDebuggerRule({
  meta: {
    schema: [
      {
        type: 'object',
        properties: {
          enabled: { type: 'boolean' },
        },
      },
    ],
    defaultOptions: [{ enabled: true }],
    messages: { unexpected: 'Unexpected debugger.' },
  },
  createOnce(context) {
    return {
      DebuggerStatement(node) {
        expectTypeOf(context.options).toEqualTypeOf<
          readonly [Readonly<DebuggerOptions>]
        >()

        if (context.options[0].enabled) {
          context.report({ node, messageId: 'unexpected' })
        }
      },
    }
  },
})

it('re-exports the generic run options and test cases', () => {
  type Definition = typeof debuggerRule

  expectTypeOf<RunOptions<Definition>>().toEqualTypeOf<
    TesterRunOptions<Definition>
  >()
  expectTypeOf<TestCases<Definition>>().toEqualTypeOf<
    TesterTestCases<Definition>
  >()
})

run({
  name: 'typed-debugger',
  rule: debuggerRule,
  valid: [
    {
      code: 'debugger;',
      options: [
        {
          enabled: false,
        },
      ],
    },
  ],
  invalid: [
    {
      code: 'debugger;',
      options: [{}],
      errors: [
        {
          messageId: 'unexpected',
        },
      ],
    },
  ],
})

it('checks tester options, error IDs and suggestion IDs from the rule', () => {
  const invalidOptions = { code: 'debugger;', options: [{ enabled: 'no' }] }

  expect(() => {
    run({
      name: 'invalid-test-types',
      rule: debuggerRule,
      valid: [
        // @ts-expect-error -- Tests provide overrides from the rule's option tuple.
        invalidOptions,
      ],
      invalid: [
        {
          code: 'debugger;',
          errors: [
            // @ts-expect-error -- Expected error IDs are inferred from the rule.
            {
              messageId: 'typo',
            },
          ],
        },
      ],
    })
    run({
      name: 'unknown-option-types',
      rule: debuggerRule,
      // @ts-expect-error -- An unknown option key is rejected.
      valid: [{ code: 'debugger;', options: [{ unknown: true }] }],
      invalid: [],
    })
    runClassic('invalid-test-types', debuggerRule, {
      valid: [],
      invalid: [
        {
          code: 'debugger;',
          errors: [
            // @ts-expect-error -- Expected suggestion IDs are checked too.
            {
              messageId: 'unexpected',
              suggestions: [
                {
                  messageId: 'typo',
                  output: '',
                },
              ],
            },
          ],
        },
      ],
    })
  }).toBeTypeOf('function')
})

it('preserves the native RuleTester hooks outside suite registration', () => {
  expect(RuleTester.describe).toBe(originalDescribe)
  expect(RuleTester.it).toBe(originalIt)
})

it('restores all RuleTester hooks when registration throws', () => {
  const nativeIt = Object.assign(vi.fn<typeof originalIt>(), {
    only: vi.fn<typeof originalIt>(),
  })

  RuleTester.it = nativeIt
  const nativeItOnly = RuleTester.itOnly
  const registration = vi
    .spyOn(RuleTester.prototype, 'run')
    .mockImplementationOnce(() => {
      throw new Error('Registration failed')
    })

  try {
    expect(() =>
      runClassic('failed-registration', debuggerRule, {
        valid: [],
        invalid: [],
      }),
    ).toThrow('Registration failed')
    expect(RuleTester.describe).toBe(originalDescribe)
    expect(RuleTester.it).toBe(nativeIt)
    expect(RuleTester.itOnly).toBe(nativeItOnly)
  } finally {
    registration.mockRestore()
    RuleTester.it = originalIt
  }
})

const plainRule: Rule = {
  meta: {
    schema: [{ type: 'boolean' }],
    messages: { plain: 'Plain rule message.' },
  },
  create(context) {
    return {
      DebuggerStatement(node) {
        context.report({
          node,
          messageId: 'plain',
        })
      },
    }
  },
}

const plainCases: TestCases<typeof plainRule> = {
  valid: [
    {
      code: 'const a = 1;',
      options: [true],
    },
  ],
  invalid: [
    {
      code: 'debugger;',
      errors: [
        {
          messageId: 'plain',
        },
      ],
    },
  ],
}

runClassic('plain-oxlint-rule', plainRule, plainCases, null)
