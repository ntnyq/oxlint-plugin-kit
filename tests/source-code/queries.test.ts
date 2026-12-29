import assert from 'node:assert/strict'
import type { ESTree, SourceCode } from '@oxlint/plugins'
import { expectTypeOf, it } from 'vitest'
import {
  defineTypedRule,
  getFunctionHeadLocation,
  getLintDirectives,
  getParenthesizedRange,
} from '../../src'
import type { LintDirective } from '../../src'
import { getParenthesizedSpan } from '../../src/source-code/queries'
import { run } from '../../src/tester/vitest'

it('adds rule IDs to the native lint directive type', () => {
  type NativeDirective = ReturnType<
    SourceCode['getDisableDirectives']
  >['directives'][number]

  expectTypeOf<
    Omit<LintDirective, 'ruleIds'>
  >().toEqualTypeOf<NativeDirective>()
  expectTypeOf<LintDirective['ruleIds']>().toEqualTypeOf<string[]>()
})

run({
  name: 'function-head-locations',
  rule: defineTypedRule({
    create({ sourceCode }) {
      const heads: string[] = []

      function collectHead(
        node: ESTree.Function | ESTree.ArrowFunctionExpression,
      ) {
        const { start, end } = getFunctionHeadLocation(node, sourceCode)

        heads.push(
          sourceCode.text.slice(
            sourceCode.getIndexFromLoc(start),
            sourceCode.getIndexFromLoc(end),
          ),
        )
      }

      return {
        FunctionDeclaration: collectHead,
        FunctionExpression: collectHead,
        ArrowFunctionExpression: collectHead,
        TSEmptyBodyFunctionExpression: collectHead,
        'Program:exit'() {
          assert.deepEqual(heads, [
            'async function foo<T extends () => number>',
            '=>',
            'async ["read"]',
            'function named',
            'function',
            'get size',
            'set size',
            'function',
            'static method',
            'abstract ["task"]<T>',
          ])
        },
      }
    },
  }),
  config: { languageOptions: { parserOptions: { lang: 'ts' } } },
  valid: [
    'async function foo<T extends () => number>(x: T) { return x() }\n'
      + 'const arrow = (x: number) => (x + 1)\n'
      + 'const obj = { async ["read"]() {} }\n'
      + 'const props = { named: function named() {}, anonymous: function() {}, get size() { return 0 }, set size(value) {} }\n'
      + 'class Box { field = function() {}; static method() {} }\n'
      + 'abstract class Contract { abstract ["task"]<T>(value: T): void; }',
  ],
  invalid: [],
})

run({
  name: 'function-head locations without delimiter tokens',
  rule: defineTypedRule({
    create() {
      const noTokens: Parameters<typeof getFunctionHeadLocation>[1] = {
        getFirstToken: () => null,
        getTokenBefore: () => null,
        getTokenAfter: () => null,
      }

      function check(node: ESTree.Function | ESTree.ArrowFunctionExpression) {
        assert.deepEqual(getFunctionHeadLocation(node, noTokens), node.loc)
      }

      return {
        FunctionDeclaration: check,
        ArrowFunctionExpression: check,
      }
    },
  }),
  valid: ['function example() {}\nconst arrow = () => 1'],
  invalid: [],
})

run({
  name: 'lint-directives',
  rule: defineTypedRule({
    create({ sourceCode }) {
      return {
        Program() {
          const { directives, problems } = getLintDirectives(sourceCode)

          assert.deepEqual(
            directives.map(({ type, ruleIds, justification }) => ({
              type,
              ruleIds,
              justification,
            })),
            [
              {
                type: 'disable-next-line',
                ruleIds: ['no-console', 'custom/rule'],
                justification: 'reason',
              },
              { type: 'enable', ruleIds: [], justification: '' },
              {
                type: 'disable-line',
                ruleIds: ['no-console'],
                justification: '',
              },
            ],
          )
          assert.deepEqual(problems, [])
        },
      }
    },
  }),
  valid: [
    '// oxlint-disable-next-line no-console, custom/rule -- reason\n'
      + 'console.log(obj)\n'
      + '/* eslint-enable */\n'
      + '/* oxlint-disable-line\nno-console */',
  ],
  invalid: [],
})

run({
  name: 'grouping-parentheses',
  rule: defineTypedRule({
    create({ settings, sourceCode }) {
      const ranges: string[] = []

      function collect(node: ESTree.Node) {
        const span = getParenthesizedSpan(sourceCode, node)
        const [start, end] = span.range

        assert.deepEqual(getParenthesizedRange(sourceCode, node), span.range)
        assert.deepEqual(span.loc, {
          start: sourceCode.getLocFromIndex(start),
          end: sourceCode.getLocFromIndex(end),
        })
        ranges.push(sourceCode.text.slice(start, end))
      }

      return {
        Identifier(node) {
          if (node.name === 'target') {
            collect(node)
          }
        },
        Literal(node) {
          if (node.value === 'target') {
            collect(node)
          }
        },
        'Program:exit'() {
          assert.deepEqual(ranges, settings['ranges'])
        },
      }
    },
  }),
  config: { languageOptions: { parserOptions: { lang: 'ts' } } },
  valid: [
    {
      code: `
        target;
        (target);
        fn(target);
        fn(((/* keep */ target)));
        new Box((target));
        new (target);
        import((target));
        if (target) fn()
        while ((target)) fn()
        do fn(); while (((target)));
        switch ((target)) {}
        try {} catch (target) {}
        const arrow = (target) => (target);
        const seq = ((target), (target));
        (target as number);
        ((target))?.method();
        type Module = import('target');
        import pkg = require('target');
      `,
      settings: {
        ranges: [
          'target',
          '(target)',
          'target',
          '((/* keep */ target))',
          '(target)',
          '(target)',
          '(target)',
          'target',
          '(target)',
          '((target))',
          '(target)',
          'target',
          'target',
          '(target)',
          '(target)',
          '(target)',
          'target',
          '((target))',
          "'target'",
          "'target'",
        ],
      },
    },
    {
      code: 'with ((target)) {}',
      languageOptions: { sourceType: 'script', parserOptions: { lang: 'js' } },
      settings: { ranges: ['(target)'] },
    },
  ],
  invalid: [],
})

run({
  name: 'explicit parenthesized expression',
  rule: defineTypedRule({
    create({ sourceCode }) {
      return {
        ExpressionStatement(statement) {
          // Model a parser that preserves parentheses as an AST node.
          const wrapper: ESTree.ParenthesizedExpression = {
            ...statement,
            loc: statement.loc,
            range: statement.range,
            type: 'ParenthesizedExpression',
            parent: statement,
          }
          const inner = { ...statement.expression, parent: wrapper }

          wrapper.expression = inner
          assert.equal(getParenthesizedSpan(sourceCode, inner), wrapper)
        },
      }
    },
  }),
  valid: ['(value)'],
  invalid: [],
})
