import { expect, expectTypeOf, it } from 'vitest'
import { defineTypedRuleFromSchema } from '../../src'
import type { RuleOptionsOf } from '../../src'
import type { RuleSchemaOptions, RuleTupleSchema } from '../../src/rules/schema'
import { run } from '../../src/tester/vitest'
import type { TestCases } from '../../src/tester/vitest'

const schema = [
  {
    type: 'object',
    properties: {
      mode: { type: 'string', enum: ['on', 'off'] },
      tags: { type: 'array', items: { type: 'string' } },
      limit: { type: 'integer' },
    },
    required: ['mode', 'tags'],
    additionalProperties: false,
  },
  { type: 'boolean' },
] as const

it('accepts deeply readonly positional schemas', () => {
  expectTypeOf<typeof schema>().toExtend<RuleTupleSchema>()
  expectTypeOf<{ type: 'boolean' }>().not.toExtend<RuleTupleSchema>()
  expectTypeOf<false>().not.toExtend<RuleTupleSchema>()
})

it('maps schema positions to a readonly option tuple', () => {
  expectTypeOf<
    RuleSchemaOptions<
      readonly [
        { type: 'boolean' },
        { type: 'string'; enum: readonly ['on', 'off'] },
      ]
    >
  >().toEqualTypeOf<readonly [boolean, 'on' | 'off']>()
  expectTypeOf<
    RuleSchemaOptions<readonly [{ type: 'array'; items: readonly [] }]>
  >().toBeNever()
})

it('preserves destructuring and array methods in both rule lifecycles', () => {
  const definition = defineTypedRuleFromSchema({
    meta: { schema: [{ type: 'boolean' }], defaultOptions: [true] },
    create(context) {
      const [enabled] = context.options

      expectTypeOf(enabled).toEqualTypeOf<boolean>()
      expectTypeOf(context.options).toEqualTypeOf<readonly [boolean]>()
      context.options.forEach(value =>
        expectTypeOf(value).toEqualTypeOf<boolean>(),
      )

      return {}
    },
    createOnce(context) {
      return {
        before() {
          const [enabled] = context.options

          expectTypeOf(context.options).toEqualTypeOf<readonly [boolean]>()
          expectTypeOf(context.options.slice()).toEqualTypeOf<boolean[]>()

          return enabled
        },
      }
    },
  })

  expectTypeOf<RuleOptionsOf<typeof definition>>().toEqualTypeOf<
    readonly [boolean]
  >()
})

it('distinguishes open and closed objects and rejects non-inferable schemas', () => {
  expectTypeOf<
    RuleSchemaOptions<
      readonly [
        { type: 'object' },
        { type: 'object'; additionalProperties: false },
      ]
    >
  >().toEqualTypeOf<readonly [Record<string, unknown>, Record<string, never>]>()
  expectTypeOf<RuleSchemaOptions<readonly { type: 'boolean' }[]>>().toBeNever()
  expectTypeOf<
    RuleSchemaOptions<
      readonly [
        {
          type: 'object'
          properties: { known: { type: 'boolean' } }
          required: readonly ['missing']
        },
      ]
    >
  >().toBeNever()
})

const rule = defineTypedRuleFromSchema({
  meta: {
    schema,
    defaultOptions: [{ mode: 'on', tags: ['debug'] }, true],
    hasSuggestions: true,
    messages: {
      unexpected: 'Unexpected {{ mode }} ({{count}}).',
      remove: 'Remove {{name}}.',
      plain: 'Plain.',
    },
  },
  create({ options, report }) {
    expectTypeOf(options[0].mode).toEqualTypeOf<'on' | 'off'>()
    expectTypeOf(options[0].tags).toEqualTypeOf<readonly string[]>()
    expectTypeOf(options[0].limit).toEqualTypeOf<number | undefined>()
    expectTypeOf(options[1]).toEqualTypeOf<boolean>()

    return {
      DebuggerStatement(node) {
        if (options[0].mode === 'on' && options[1]) {
          report({
            node,
            messageId: 'unexpected',
            data: { mode: options[0].mode, count: options[0].tags.length },
            suggest: [
              {
                messageId: 'remove',
                data: { name: 'debugger' },
                fix: fixer => fixer.remove(node),
              },
              {
                desc: 'Delete the statement.',
                fix: fixer => fixer.remove(node),
              },
              { messageId: 'plain', fix: fixer => fixer.remove(node) },
            ],
          })
        }
      },
    }
  },
})

run({
  name: 'schema-driven-rule',
  rule,
  valid: [
    { code: 'debugger;', options: [{ mode: 'off' }] },
    { code: 'debugger;', options: [{}, false] },
  ],
  invalid: [
    {
      code: 'debugger;',
      errors: [
        {
          messageId: 'unexpected',
          data: { mode: 'on', count: 1 },
          suggestions: [
            { messageId: 'remove', data: { name: 'debugger' }, output: '' },
            { desc: 'Delete the statement.', output: '' },
            { messageId: 'plain', output: '' },
          ],
        },
      ],
    },
  ],
})

it('checks tuple defaults and tester option overrides against the schema', () => {
  expect(rule.meta?.schema).toBe(schema)

  type Options = RuleOptionsOf<typeof rule>
  expectTypeOf<Options[1]>().toEqualTypeOf<boolean>()
  type ValidCase = TestCases<typeof rule>['valid'][number]
  expectTypeOf<{
    code: string
    options: [{ tags: [1] }]
  }>().not.toExtend<ValidCase>()
  expectTypeOf<{
    code: string
    options: [{ mode: 'maybe' }]
  }>().not.toExtend<ValidCase>()
  expectTypeOf<{
    code: string
    options: [{ limit: 2 }, true]
  }>().toExtend<ValidCase>()

  defineTypedRuleFromSchema({
    meta: {
      schema: [{ type: 'number' }],
      // @ts-expect-error -- The default must match the inferred numeric option.
      defaultOptions: [true],
    },
    create: () => ({}),
  })
  defineTypedRuleFromSchema({
    // @ts-expect-error -- Each positional option needs a default value.
    meta: { schema: [{ type: 'boolean' }] },
    create: () => ({}),
  })
  defineTypedRuleFromSchema({
    meta: {
      // @ts-expect-error -- Complex schemas can use the explicit tuple API.
      schema: [{ type: 'array', items: [{ type: 'number' }] }],
    },
    create: () => ({}),
  })
  defineTypedRuleFromSchema({
    meta: {
      schema,
      // @ts-expect-error -- An array option must contain the schema's item type.
      defaultOptions: [{ mode: 'on', tags: [1] }, true],
    },
    create: () => ({}),
  })

  const empty = defineTypedRuleFromSchema({
    meta: { schema: [] },
    create: () => ({}),
  })

  expectTypeOf<RuleOptionsOf<typeof empty>>().toEqualTypeOf<readonly []>()
})

const openRule = defineTypedRuleFromSchema({
  meta: {
    schema: [
      {
        type: 'object',
        properties: { flag: { type: 'boolean' } },
        required: ['flag'],
      },
    ],
    defaultOptions: [{ flag: true, extra: 'default' }],
  },
  create({ options }) {
    expectTypeOf(options[0].flag).toEqualTypeOf<boolean>()

    return {}
  },
})

run({
  name: 'object schema with additional properties',
  rule: openRule,
  valid: [{ code: 'debugger;', options: [{ extra: 123 }] }],
  invalid: [],
})

it('checks known properties in open schema overrides', () => {
  type ValidCase = TestCases<typeof openRule>['valid'][number]
  expectTypeOf<{
    code: string
    options: [{ flag: 'no' }]
  }>().not.toExtend<ValidCase>()
})
