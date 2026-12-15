import type { Rule } from '@oxlint/plugins'
import { expect, expectTypeOf, it } from 'vitest'
import { defineTypedRule, defineTypedRuleFromSchema } from '../../src'
import type {
  RuleDiagnostic,
  RuleMessageIdOf,
  RuleOptionsOf,
  TypedRule,
} from '../../src'

it('checks report IDs and returns the original rule object', () => {
  const definition = {
    meta: { messages: { unexpected: 'Unexpected debugger.' } },
    create() {
      throw new Error('The rule should only be defined')
    },
  }

  expect(defineTypedRule(definition)).toBe(definition)

  const rule = defineTypedRule({
    meta: {
      messages: { unexpected: 'Unexpected debugger.', remove: 'Remove it.' },
    },
    create(context) {
      return {
        DebuggerStatement(node) {
          context.report({ node, messageId: 'unexpected' })
          context.report({ node, message: 'Raw message.' })
          context.report({
            loc: node.loc,
            messageId: 'unexpected',
            suggest: [
              { messageId: 'remove', fix: fixer => fixer.remove(node) },
            ],
          })
          // @ts-expect-error -- An unknown diagnostic ID is rejected.
          context.report({ node, messageId: 'typo' })
          // @ts-expect-error -- A report needs a node or a location.
          context.report({ messageId: 'unexpected' })
          // @ts-expect-error -- A report needs a message or message ID.
          context.report({ node })
          // @ts-expect-error -- Nullish metadata alone cannot supply a message.
          context.report({ node, message: null, messageId: undefined })
          context.report({
            node,
            messageId: 'unexpected',
            // @ts-expect-error -- Suggestion IDs use the same message keys.
            suggest: [{ messageId: 'typo', fix: fixer => fixer.remove(node) }],
          })
          expectTypeOf(context.report)
            .parameter(0)
            .toEqualTypeOf<RuleDiagnostic<'unexpected' | 'remove'>>()
        },
      }
    },
  })

  expectTypeOf(rule).toMatchTypeOf<Rule>()
  expectTypeOf<RuleMessageIdOf<typeof rule>>().toEqualTypeOf<
    'unexpected' | 'remove'
  >()
  expectTypeOf(rule).toExtend<
    TypedRule<undefined, 'unexpected' | 'remove' | 'other'>
  >()

  defineTypedRule({
    create(context) {
      return {
        Program(node) {
          // @ts-expect-error -- A rule using IDs must declare its messages.
          context.report({ node, messageId: 'typo' })
        },
      }
    },
  })
})

interface DebuggerOptions {
  enabled: boolean
}

it('accepts an explicit message ID with native or curried options', () => {
  const definition = {
    meta: { messages: { unexpected: 'Unexpected debugger.' } },
    create: () => ({}),
    createOnce() {
      return {
        before: () => false,
      }
    },
  }

  const native = defineTypedRule<'unexpected'>(definition)
  const curried =
    defineTypedRule<readonly [enabled?: boolean]>()<'unexpected'>(definition)

  expect(native).toBe(definition)
  expect(curried).toBe(definition)
  expectTypeOf<RuleMessageIdOf<typeof native>>().toEqualTypeOf<'unexpected'>()
  expectTypeOf<RuleMessageIdOf<typeof curried>>().toEqualTypeOf<'unexpected'>()
  expectTypeOf<RuleOptionsOf<typeof curried>>().toEqualTypeOf<
    readonly [enabled?: boolean]
  >()
})

it('accepts explicit options and message ID types in one call', () => {
  const rule = defineTypedRule<readonly [DebuggerOptions], 'unexpected'>({
    meta: {
      schema: [{ type: 'object' }],
      defaultOptions: [{ enabled: true }],
      messages: { unexpected: 'Unexpected debugger.' },
    },
    create(context) {
      expectTypeOf(context.options).toEqualTypeOf<
        readonly [Readonly<DebuggerOptions>]
      >()
      // @ts-expect-error -- Oxlint freezes nested options.
      context.options[0].enabled = false
      expectTypeOf(context.report)
        .parameter(0)
        .toEqualTypeOf<RuleDiagnostic<'unexpected'>>()

      return {}
    },
  })

  expectTypeOf(rule).toMatchTypeOf<Rule>()
  expectTypeOf<RuleOptionsOf<typeof rule>>().toEqualTypeOf<
    readonly [DebuggerOptions]
  >()
  expectTypeOf<RuleMessageIdOf<typeof rule>>().toEqualTypeOf<'unexpected'>()

  defineTypedRule<readonly [DebuggerOptions], 'unexpected'>({
    // @ts-expect-error -- Required options must have defaults.
    meta: { schema: false, messages: { unexpected: 'Unexpected debugger.' } },
    create: () => ({}),
  })

  defineTypedRule<readonly [DebuggerOptions], 'unexpected'>({
    // @ts-expect-error -- Explicit message IDs must be defined in metadata.
    meta: { schema: false, defaultOptions: [{ enabled: true }] },
    create: () => ({}),
  })

  defineTypedRule<readonly [DebuggerOptions], 'unexpected'>({
    // @ts-expect-error -- Oxlint requires a schema for nonempty defaults.
    meta: {
      defaultOptions: [{ enabled: true }],
      messages: { unexpected: 'Unexpected debugger.' },
    },
    create: () => ({}),
  })
})

it('returns the original schema-defined rule and infers its option tuple', () => {
  const definition = {
    meta: {
      schema: [{ type: 'boolean' }],
      defaultOptions: [true],
    },
    create() {
      throw new Error('The rule should only be defined')
    },
  } as const

  const rule = defineTypedRuleFromSchema(definition)

  expect(rule).toBe(definition)
  expectTypeOf<RuleOptionsOf<typeof rule>>().toEqualTypeOf<readonly [boolean]>()
})

const defineDebuggerRule = defineTypedRule<readonly [DebuggerOptions]>()
const create = () => ({})

it('allows empty and optional option tuples without defaults', () => {
  const definition = { create }

  expect(defineTypedRule<[]>()(definition)).toBe(definition)
  expect(defineTypedRule<readonly []>()(definition)).toBe(definition)
  expect(defineTypedRule<[enabled?: boolean]>()(definition)).toBe(definition)
  expect(defineTypedRule<readonly [enabled?: boolean]>()(definition)).toBe(
    definition,
  )

  // @ts-expect-error -- A required mutable tuple still needs defaults.
  defineTypedRule<[enabled: boolean]>()(definition)
})

it('requires a schema that accepts options for nonempty defaults', () => {
  const define = defineTypedRule<readonly [boolean]>()

  defineTypedRule({ meta: { schema: [], defaultOptions: [] }, create })
  const unchecked = define({
    meta: { schema: false, defaultOptions: [true] },
    create,
  })

  expect(unchecked.meta?.schema).toBe(false)
  define({
    meta: {
      schema: { type: 'array', items: { type: 'boolean' } },
      defaultOptions: [true],
    },
    create,
  })

  const invalid = {
    meta: { schema: [], defaultOptions: [true] },
    create,
  } as const

  // @ts-expect-error -- An empty positional schema accepts no defaults.
  defineTypedRule(invalid)
  // @ts-expect-error -- The curried form has the same schema requirements.
  define(invalid)
  // @ts-expect-error -- Inline empty arrays must not match an object schema.
  defineTypedRule({ meta: { schema: [], defaultOptions: [true] }, create })

  const tooMany = {
    meta: { schema: [{ type: 'boolean' }], defaultOptions: [true, false] },
    create,
  } as const

  // @ts-expect-error -- The shorthand defines a maximum option count.
  defineTypedRule(tooMany)
  const withMessages = {
    ...tooMany,
    meta: { ...tooMany.meta, messages: { unexpected: 'Unexpected.' } },
  }

  // @ts-expect-error -- Message inference must not bypass the position check.
  defineTypedRule(withMessages)
  // @ts-expect-error -- Explicit tuples must respect that maximum too.
  defineTypedRule<readonly [boolean, boolean], never>(tooMany)
  defineTypedRule<[boolean, boolean?]>()({
    // @ts-expect-error -- The second optional entry has a default but no schema.
    meta: { schema: [{}], defaultOptions: [true, false] },
    create,
  })
  defineTypedRule({
    // @ts-expect-error -- A full schema describes the array of options.
    meta: { schema: { type: 'boolean' }, defaultOptions: [true] },
    create,
  })
  defineTypedRule({
    meta: { schema: [{}, {}], defaultOptions: [true] },
    create,
  })
  defineTypedRule<[boolean, boolean?]>()({
    meta: { schema: [{}], defaultOptions: [true] },
    create,
  })
})

it('types optional rule options and requires defaults for required options', () => {
  const rule = defineTypedRule<readonly [DebuggerOptions?]>()({
    create(context) {
      expectTypeOf(context.options[0]).toEqualTypeOf<
        Readonly<DebuggerOptions> | undefined
      >()

      return {}
    },
  })

  expect(rule.meta).toBeUndefined()

  defineDebuggerRule({
    // @ts-expect-error -- Required options must have defaults.
    meta: {
      messages: {
        unexpected: 'Unexpected debugger.',
      },
    },
    create: () => ({}),
  })
})
