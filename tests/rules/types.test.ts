import type { ESTree, Options, Rule } from '@oxlint/plugins'
import { expectTypeOf, it } from 'vitest'
import type {
  OxlintRuleOptions,
  RuleContext,
  RuleDiagnostic,
  RuleMessageIdOf,
  RuleMessagesOf,
  RuleOptions,
  RuleOptionsOf,
  TypedRule,
} from '../../src/rules/types'

it('accepts a readonly list of rule options', () => {
  expectTypeOf<RuleOptions>().toEqualTypeOf<readonly unknown[]>()
})

it('preserves literal message templates for typed rules', () => {
  type Messages = { unexpected: 'Unexpected {{name}}.' }
  type Definition = TypedRule<undefined, 'unexpected', Messages>

  expectTypeOf<RuleMessagesOf<Definition>>().toEqualTypeOf<Messages>()
  expectTypeOf<RuleMessagesOf<Rule>>().toEqualTypeOf<Record<string, string>>()
})

it('exposes deeply readonly context options and checks report data', () => {
  type Context = RuleContext<
    readonly [{ nested: { enabled: boolean } }],
    'unexpected',
    { unexpected: 'Unexpected {{name}}.' }
  >
  type Report = Parameters<Context['report']>[0]
  type Node = ESTree.DebuggerStatement

  expectTypeOf<Pick<Context, 'options'>>().toEqualTypeOf<{
    readonly options: readonly [
      { readonly nested: { readonly enabled: boolean } },
    ]
  }>()
  expectTypeOf<{
    node: Node
    messageId: 'unexpected'
    data: { name: string }
  }>().toExtend<Report>()
  expectTypeOf<{ node: Node; messageId: 'unexpected' }>().not.toExtend<Report>()
})

it('checks interpolation data for every ID in a dynamic report', () => {
  type Context = RuleContext<
    readonly [],
    'remove' | 'rename',
    { remove: 'Remove {{item}}.'; rename: 'Rename to {{name}}.' }
  >

  function report(
    context: Context,
    node: ESTree.DebuggerStatement,
    messageId: 'remove' | 'rename',
  ) {
    context.report({ node, message: 'Report without a message ID.' })
    context.report({ node, messageId, data: { item: 'old', name: 'new' } })
    // @ts-expect-error -- Either message may be selected and require its data.
    context.report({ node, messageId, data: { item: 'old' } })
  }

  expectTypeOf(report).returns.toBeVoid()
})

it('retains assignability when widening the message ID type', () => {
  type NarrowRule = TypedRule<undefined, 'a', { a: 'A' }>
  expectTypeOf<NarrowRule>().toExtend<TypedRule<undefined, 'a' | 'b'>>()
})

it('uses Oxlint options and string message IDs for a native rule', () => {
  expectTypeOf<OxlintRuleOptions>().toEqualTypeOf<Readonly<Options>>()
  expectTypeOf<RuleOptionsOf<Rule>>().toEqualTypeOf<OxlintRuleOptions>()
  expectTypeOf<RuleMessageIdOf<Rule>>().toEqualTypeOf<string>()
})

it('requires a diagnostic location and a message', () => {
  type Diagnostic = RuleDiagnostic<'unexpected'>
  type Node = ESTree.DebuggerStatement

  expectTypeOf<{ node: Node; message: 'Raw message.' }>().toExtend<Diagnostic>()
  expectTypeOf<{ messageId: 'unexpected' }>().not.toExtend<Diagnostic>()
  expectTypeOf<{ node: Node }>().not.toExtend<Diagnostic>()
  expectTypeOf<{
    node: Node
    message: null
    messageId: undefined
  }>().not.toExtend<Diagnostic>()
})
