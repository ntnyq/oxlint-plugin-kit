import assert from 'node:assert/strict'
import type { ESTree, PunctuatorToken, Rule } from '@oxlint/plugins'
import { RuleTester } from 'oxlint/plugins-dev'
import { expect, expectTypeOf, it } from 'vitest'
import {
  defineTypedRule,
  findAncestor,
  getStaticPropertyName,
  getStaticValue,
  hasSideEffect,
  isNodeOfType,
  isPunctuator,
  unwrapExpression,
} from '../src'
import type {
  LiteralOf,
  NodeOfType,
  RuleDiagnostic,
  RuleMessageIdOf,
  RuleOptionsOf,
} from '../src'
import { run, runClassic } from '../src/vitest-tester'
import type { TestCases } from '../src/vitest-tester'

const originalDescribe = RuleTester.describe
const originalIt = RuleTester.it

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

it('requires complete overrides where Oxlint cannot fill in required fields', () => {
  const rule = defineTypedRule<
    readonly [
      {
        nested: { enabled: boolean }
        optional?: { enabled: boolean }
        variant: { mode: 'a'; limit: number } | { mode: 'b'; label: string }
      },
      DebuggerOptions?,
    ]
  >()({
    meta: {
      schema: false,
      defaultOptions: [
        { nested: { enabled: true }, variant: { mode: 'a', limit: 1 } },
      ],
    },
    create: () => ({}),
  })

  type ValidCase = TestCases<typeof rule>['valid'][number]
  expectTypeOf<{
    code: string
    options: [{ nested: {} }]
  }>().toExtend<ValidCase>()
  expectTypeOf<{
    code: string
    options: [{ optional: {} }]
  }>().not.toExtend<ValidCase>()
  expectTypeOf<{
    code: string
    options: [{ variant: { mode: 'b' } }]
  }>().not.toExtend<ValidCase>()
  expectTypeOf<{ code: string; options: [{}, {}] }>().not.toExtend<ValidCase>()
  expectTypeOf<{
    code: string
    options: [{}, { enabled: false }]
  }>().toExtend<ValidCase>()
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
runClassic('plain-oxlint-rule', plainRule, plainCases)

function matchesNode(
  node: ESTree.Node,
  type: 'Identifier' | 'Literal',
): boolean {
  if (isNodeOfType(node, type)) {
    return true
  }
  expectTypeOf(node).toEqualTypeOf<ESTree.Node>()
  return false
}

function matchesToken(token: PunctuatorToken, value: string): boolean {
  if (isPunctuator(token, value)) {
    return true
  }
  expectTypeOf(token).toEqualTypeOf<PunctuatorToken>()
  return false
}

run({
  name: 'dynamic-token-and-node-tests',
  rule: defineTypedRule({
    create({ sourceCode }) {
      return {
        Program(node) {
          const token = sourceCode.getLastToken(node)
          assert(isPunctuator(token))
          assert.equal(matchesToken(token, ';'), true)
          assert.equal(matchesToken(token, ','), false)
          assert.equal(matchesNode(node, 'Identifier'), false)
        },
      }
    },
  }),
  valid: ['const value = 1;'],
  invalid: [],
})

run({
  name: 'find-ancestor',
  rule: defineTypedRule({
    create() {
      return {
        ReturnStatement(node) {
          const declaration = findAncestor(node, 'FunctionDeclaration')
          expectTypeOf(declaration).toEqualTypeOf<
            NodeOfType<'FunctionDeclaration'> | undefined
          >()
          assert.equal(declaration?.id?.name, 'inner')
          assert.equal(findAncestor(node, 'ReturnStatement'), undefined)
        },
        Program(node) {
          assert.equal(findAncestor(node, 'Program'), undefined)
        },
      }
    },
  }),
  valid: ['function outer() { function inner() { if (true) return 1; } }'],
  invalid: [],
})

run({
  name: 'expression-utilities',
  rule: defineTypedRule({
    create({ settings, sourceCode }) {
      return {
        ExpressionStatement({ expression }) {
          const inner = unwrapExpression(expression)
          assert.equal(inner.type, settings['type'])
          assert.deepEqual(
            getStaticValue(expression),
            settings['known'] ? { value: settings['value'] } : undefined,
          )
          assert.equal(hasSideEffect(expression), settings['effect'] ?? false)

          if (isNodeOfType(inner, 'MemberExpression')) {
            assert.equal(getStaticPropertyName(inner), settings['property'])
          }

          const lastToken = sourceCode.getLastToken(sourceCode.ast)
          if (isPunctuator(lastToken, ';')) {
            expectTypeOf(lastToken).toEqualTypeOf<
              PunctuatorToken & { value: ';' }
            >()
          }
        },
      }
    },
  }),
  config: {
    languageOptions: {
      parserOptions: {
        lang: 'ts',
      },
    },
  },
  valid: [
    {
      code: '((42 as number) satisfies number)!;',
      settings: { type: 'Literal', known: true, value: 42 },
    },
    { code: 'void 0;', settings: { type: 'UnaryExpression', known: true } },
    {
      code: 'void work();',
      settings: { type: 'UnaryExpression', effect: true },
    },
    {
      code: 'false && work();',
      settings: { type: 'LogicalExpression', known: true, value: false },
    },
    {
      code: 'true ? `a${2}` : work();',
      settings: { type: 'ConditionalExpression', known: true, value: 'a2' },
    },
    { code: '+1n;', settings: { type: 'UnaryExpression', effect: true } },
    {
      code: "'read' + 'File';",
      settings: { type: 'BinaryExpression', known: true, value: 'readFile' },
    },
    {
      code: '10 * 1000 + (true - null);',
      settings: { type: 'BinaryExpression', known: true, value: 10001 },
    },
    {
      code: "'3' < 4n && 9n / 2n === 4n && (2 ** 3 | 1) == '9';",
      settings: { type: 'LogicalExpression', known: true, value: true },
    },
    {
      code: "(void 0) + '!';",
      settings: { type: 'BinaryExpression', known: true, value: 'undefined!' },
    },
    { code: '1n + 1;', settings: { type: 'BinaryExpression', effect: true } },
    { code: '1n / 0n;', settings: { type: 'BinaryExpression', effect: true } },
    {
      code: '2n ** -1n;',
      settings: { type: 'BinaryExpression', effect: true },
    },
    {
      code: '2 * work();',
      settings: { type: 'BinaryExpression', effect: true },
    },
    {
      code: "'key' in 0;",
      settings: { type: 'BinaryExpression', effect: true },
    },
    {
      code: "object['read' + 'File'];",
      settings: {
        type: 'MemberExpression',
        property: 'readFile',
        effect: true,
      },
    },
    {
      code: 'typeof null;',
      settings: { type: 'UnaryExpression', known: true, value: 'object' },
    },
    {
      code: 'object?.name;',
      settings: { type: 'ChainExpression', effect: true },
    },
    {
      code: 'object.name;',
      settings: { type: 'MemberExpression', property: 'name', effect: true },
    },
    {
      code: 'object["name"];',
      settings: { type: 'MemberExpression', property: 'name', effect: true },
    },
    {
      code: 'object[key];',
      settings: { type: 'MemberExpression', effect: true },
    },
    {
      code: 'object[-1];',
      settings: { type: 'MemberExpression', property: '-1', effect: true },
    },
    {
      code: 'object[/name/];',
      settings: { type: 'MemberExpression', effect: true },
    },
    { code: '[1, , () => work()];', settings: { type: 'ArrayExpression' } },
    {
      code: '[...items];',
      settings: { type: 'ArrayExpression', effect: true },
    },
    {
      code: '({ [`name`]: 1, get value() { return work() } });',
      settings: { type: 'ObjectExpression' },
    },
    {
      code: '({ [key]: 1 });',
      settings: { type: 'ObjectExpression', effect: true },
    },
  ],
  invalid: [],
})

it('narrows nodes by discriminant and literals by value type', () => {
  expectTypeOf<
    NodeOfType<'FunctionDeclaration'>
  >().toMatchTypeOf<ESTree.Function>()
  expectTypeOf<
    NodeOfType<'FunctionDeclaration'>['type']
  >().toEqualTypeOf<'FunctionDeclaration'>()
  expectTypeOf<
    NodeOfType<'ClassDeclaration' | 'ClassExpression'>['type']
  >().toEqualTypeOf<'ClassDeclaration' | 'ClassExpression'>()
  expectTypeOf<LiteralOf<string>>().toEqualTypeOf<ESTree.StringLiteral>()
  expectTypeOf<LiteralOf<null>>().toEqualTypeOf<ESTree.NullLiteral>()
  expectTypeOf<LiteralOf<RegExp>>().toEqualTypeOf<ESTree.RegExpLiteral>()
  expectTypeOf<LiteralOf<boolean | number>>().toEqualTypeOf<
    ESTree.BooleanLiteral | ESTree.NumericLiteral
  >()
  expectTypeOf<LiteralOf<'theme'>['value']>().toEqualTypeOf<'theme'>()
  expect(isNodeOfType(undefined, 'Program')).toBe(false)
})

run({
  name: 'scope-aware-static-evaluation',
  rule: defineTypedRule({
    create({ settings, sourceCode }) {
      const values: unknown[] = []
      const properties: unknown[] = []
      return {
        ExpressionStatement({ expression }) {
          if (expression.type === 'MemberExpression') {
            properties.push(
              getStaticPropertyName(expression, sourceCode) ?? null,
            )
            assert.equal(getStaticPropertyName(expression), undefined)
            return
          }
          values.push(getStaticValue(expression, sourceCode) ?? null)
          assert.equal(getStaticValue(expression), undefined)
        },
        'Program:exit'() {
          assert.deepEqual(values, settings['values'])
          assert.deepEqual(properties, settings['properties'])
        },
      }
    },
  }),
  config: { languageOptions: { parserOptions: { lang: 'ts' } } },
  valid: [
    {
      code: `
        import { unknown } from 'pkg'
        const prefix = 'r', key = prefix + 'un'
        const suffix = key as string
        const answer = true ? \`\${suffix}!\` : unknown
        answer;
        api[key];
        { const key = -1; api[key] }
        const shadow = (key) => { api[key] }
        const missing = void 0
        missing === (void 0);
        let mutable = 1
        mutable;
        future;
        const future = 'future'
        const a = b, b = a
        b;
        unknown;
        const reassigned = 'before'
        reassigned += '!';
        reassigned;
        const { key: destructured } = { key: 'run' }
        destructured;
        function hoisted() { key; }
        switch (unknown) {
          case 0: const branch = 'only in case 0'; break
          case 1: branch;
        }
      `,
      settings: {
        values: [
          { value: 'run!' },
          { value: true },
          ...Array.from({ length: 9 }, () => null),
        ],
        properties: ['run', '-1', null],
      },
    },
  ],
  invalid: [],
})

run({
  name: 'static helpers as array callbacks',
  rule: defineTypedRule({
    create() {
      return {
        ArrayExpression(node) {
          const members = node.elements.filter(element =>
            isNodeOfType(element, 'MemberExpression'),
          )
          assert.deepEqual(members.map(getStaticPropertyName), [
            'first',
            undefined,
          ])
          const keys = members.flatMap(member =>
            member.computed ? [member.property] : [],
          )
          assert.deepEqual(keys.map(getStaticValue), [
            { value: 'first' },
            undefined,
          ])
        },
      }
    },
  }),
  valid: ["const key = 'second'; [object['first'], object[key]]"],
  invalid: [],
})

run({
  name: 'scoped evaluation limits',
  rule: defineTypedRule({
    create({ sourceCode }) {
      return {
        ExpressionStatement({ expression }) {
          assert.equal(getStaticValue(expression, sourceCode), undefined)
        },
      }
    },
  }),
  valid: [
    "const v0 = 'a';" +
      Array.from(
        { length: 30 },
        (_, i) => `const v${i + 1} = v${i} + v${i};`,
      ).join('') +
      'v30;',
    'const v0 = 2n;' +
      Array.from(
        { length: 20 },
        (_, i) => `const v${i + 1} = v${i} * v${i};`,
      ).join('') +
      'v20;',
    'const v0 = 1;' +
      Array.from({ length: 3000 }, (_, i) => `const v${i + 1} = v${i};`).join(
        '',
      ) +
      'v3000;',
  ],
  invalid: [],
})
