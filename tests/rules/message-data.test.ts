import { expectTypeOf, it } from 'vitest'
import { defineTypedRule } from '../../src'
import type { RuleMessageIdOf } from '../../src'
import type {
  MessageDataFor,
  MessageIdFor,
  WithMessageData,
} from '../../src/rules/message-data'
import { run } from '../../src/tester/vitest'
import type { TestCases } from '../../src/tester/vitest'

it('converts numeric message keys to strings and excludes symbol keys', () => {
  expectTypeOf<
    MessageIdFor<{
      1: 'First.'
      plain: 'Plain.'
      [Symbol.iterator]: 'Ignored.'
    }>
  >().toEqualTypeOf<'1' | 'plain'>()
  expectTypeOf<MessageIdFor<Record<string, string>>>().toEqualTypeOf<string>()
})

it('requires data for every placeholder across the selected message IDs', () => {
  type Messages = { use: 'Use {{ name }}.'; count: 'Found {{count}}.' }
  type Data = MessageDataFor<Messages, 'use' | 'count', true>

  expectTypeOf<{ data: { name: string; count: number } }>().toExtend<Data>()
  expectTypeOf<{ data: { name: string } }>().not.toExtend<Data>()
  expectTypeOf<{
    data: { name: undefined; count: number }
  }>().not.toExtend<Data>()
})

it('recovers nested placeholders and trims interpolation whitespace', () => {
  type Data = MessageDataFor<
    { invalid: 'Broken {{ nested {{\u00a0name\t}}.' },
    'invalid',
    true
  >

  expectTypeOf<{ data: { name: string } }>().toExtend<Data>()
  expectTypeOf<{ data: { nested: string } }>().not.toExtend<Data>()
  expectTypeOf<
    MessageDataFor<{ plain: 'Plain.' }, 'plain', true>
  >().toBeUnknown()
})

it('refines descriptor data by message ID and whether data is required', () => {
  type Messages = { remove: 'Remove {{item}}.'; plain: 'Plain.' }
  type Descriptor = { messageId: 'remove' | 'plain'; output: string }
  type RequiredData = WithMessageData<Descriptor, Messages, true>
  type OptionalData = WithMessageData<Descriptor, Messages, false>

  expectTypeOf<{
    messageId: 'plain'
    output: string
  }>().toExtend<RequiredData>()
  expectTypeOf<{
    messageId: 'remove'
    output: string
    data: { item: string }
  }>().toExtend<RequiredData>()
  expectTypeOf<{
    messageId: 'remove'
    output: string
  }>().not.toExtend<RequiredData>()
  expectTypeOf<{
    messageId: 'remove'
    output: string
  }>().toExtend<OptionalData>()
  expectTypeOf<{
    messageId: 'remove'
    output: string
    data: { count: number }
  }>().not.toExtend<OptionalData>()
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
