import { expect, expectTypeOf, it } from 'vitest'
import { defineTypedRule, defineTypedRuleFromSchema } from '../src'
import type { RuleMessageIdOf, RuleOptionsOf, TypedRule } from '../src'
import { run } from '../src/vitest-tester'
import type { TestCases } from '../src/vitest-tester'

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

it('retains assignability when widening the message ID type', () => {
  const narrowRule = defineTypedRule({
    meta: { messages: { a: 'A' } },
    create: () => ({}),
  })
  expectTypeOf(narrowRule).toExtend<TypedRule<undefined, 'a' | 'b'>>()
})

it('infers data for templates with many placeholders', () => {
  const part =
    '{{name}} {{name}} {{name}} {{name}} {{name}} {{name}} {{name}} {{name}} '
  const longRule = defineTypedRule({
    meta: {
      messages: {
        long: `${part}${part}${part}${part}${part}${part}${part}${part}${part}${part}{{end}}`,
      },
    },
    create(context) {
      return {
        Program(node) {
          context.report({
            node,
            messageId: 'long',
            data: { name: 'sample', end: '.' },
          })
          // @ts-expect-error -- Placeholders at the end of a long template are checked.
          context.report({ node, messageId: 'long', data: { name: 'sample' } })
        },
      }
    },
  })
  expectTypeOf<RuleMessageIdOf<typeof longRule>>().toEqualTypeOf<'long'>()
})

const numberedRule = defineTypedRule({
  meta: {
    messages: {
      1: 'Use {{name}}.',
      2: 'Count {{count}}.',
      3: 'Other {{other}}.',
    },
  },
  create(context) {
    return {
      Program(node) {
        const messageId = node.body.length ? '1' : '2'
        context.report({
          node,
          messageId,
          data: { name: 'debugger', count: 0 },
        })
      },
    }
  },
})

it('requires the placeholders that any possible message ID may use', () => {
  const dynamicRule = defineTypedRule({
    meta: { messages: { 1: '{{name}}', 2: '{{count}}', 3: '{{other}}' } },
    create(context) {
      return {
        Program(node) {
          const messageId = node.body.length ? '1' : '2'
          // @ts-expect-error -- The selected message can require count.
          context.report({ node, messageId, data: { name: 'debugger' } })
          // @ts-expect-error -- Numeric keys still need their literal placeholder data.
          context.report({ node, messageId: '1' })
          // @ts-expect-error -- Unknown string IDs still fail validation.
          context.report({ node, messageId: 'invalid' })
        },
      }
    },
  })
  expectTypeOf<RuleMessageIdOf<typeof dynamicRule>>().toEqualTypeOf<
    '1' | '2' | '3'
  >()
})

run({
  name: 'numeric message keys and a union of message IDs',
  rule: numberedRule,
  valid: [],
  invalid: [
    {
      code: 'debugger;',
      errors: [{ messageId: '1', data: { name: 'debugger' } }],
    },
    { code: '', errors: [{ messageId: '2', data: { count: 0 } }] },
  ],
})

it('checks report and suggestion data against the selected message ID', () => {
  const literalRule = defineTypedRule({
    meta: {
      messages: {
        error: 'Use {{ name }} and {{count}}.',
        remove: 'Remove {{ item }}.',
        plain: 'Plain.',
      },
    },
    create(context) {
      return {
        Program(node) {
          context.report({ node, messageId: 'plain' })
          context.report({
            node,
            message: 'Inline {{value}}.',
            data: { value: 1 },
          })
          context.report({
            node,
            messageId: 'error',
            data: { name: 'abc', count: 1 },
          })
          // @ts-expect-error -- Placeholder data is required with a literal template.
          context.report({ node, messageId: 'error' })
          // @ts-expect-error -- A misspelled key leaves the placeholder unresolved.
          context.report({
            node,
            messageId: 'error',
            data: { misspelled: 'abc', count: 1 },
          })
          // @ts-expect-error -- Undefined does not interpolate a value.
          context.report({
            node,
            messageId: 'error',
            data: { name: 'abc', count: undefined },
          })
          context.report({
            node,
            messageId: 'plain',
            suggest: [
              // @ts-expect-error -- Suggestions require data for their own message.
              { messageId: 'remove', fix: fixer => fixer.remove(node) },
            ],
          })
        },
      }
    },
  })

  type ErrorCase = Extract<
    TestCases<typeof literalRule>['invalid'][number]['errors'],
    unknown[]
  >[number]
  expectTypeOf<{ messageId: 'error' }>().toExtend<ErrorCase>()
  expectTypeOf<{
    messageId: 'error'
    data: { name: 'abc'; count: 1 }
  }>().toExtend<ErrorCase>()
  expectTypeOf<{
    messageId: 'error'
    data: { name: 'abc' }
  }>().not.toExtend<ErrorCase>()
  expectTypeOf<{
    messageId: 'plain'
    suggestions: [{ messageId: 'remove'; data: { name: 'abc' }; output: '' }]
  }>().not.toExtend<ErrorCase>()

  const defineWithOptions = defineTypedRule<readonly [boolean]>()
  defineWithOptions({
    meta: {
      schema: [{ type: 'boolean' }],
      defaultOptions: [true],
      messages: { error: 'Use {{ name }}.' },
    },
    createOnce(context) {
      return {
        Program(node) {
          // @ts-expect-error -- The explicit option tuple still infers literal templates.
          context.report({ node, messageId: 'error' })
        },
      }
    },
  })

  const message: string = process.env['TEST_MESSAGE'] ?? 'Use {{ name }}.'
  defineTypedRule({
    meta: { messages: { error: message } },
    create(context) {
      return {
        Program(node) {
          context.report({ node, messageId: 'error' })
        },
      }
    },
  })
})
