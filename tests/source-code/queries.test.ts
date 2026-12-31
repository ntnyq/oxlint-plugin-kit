import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import type { ESTree, SourceCode } from '@oxlint/plugins'
import { expectTypeOf, it } from 'vitest'
import {
  defineTypedRule,
  getFunctionHeadLocation,
  getLinesBetween,
  isNodeOnSingleLine,
  getLintDirectives,
  getParenthesizedRange,
  isRuleDisabledAt,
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

run({
  name: 'rule disable regions and line directives',
  rule: defineTypedRule({
    createOnce(context) {
      return {
        ExpressionStatement(node) {
          assert.equal(
            isRuleDisabledAt(context.sourceCode, node, 'demo/check'),
            context.sourceCode.getText(node).startsWith('hidden'),
          )
        },
      }
    },
  }),
  valid: [
    '/* oxlint-enable demo/check */visible();/* oxlint-disable demo/check */hidden();/* oxlint-disable demo/check */hidden();/* oxlint-enable demo/check */visible()',
    '/* eslint-disable-next-line demo/check\r\n */\r\nhidden()\r\nvisible()',
    'hidden(); /* oxlint-disable-line demo/check */ visible()',
    'visible(); /* oxlint-disable-next-line demo/check */ hidden();\nhidden();\nvisible()',
    'hidden(); /* oxlint-disable-line */ hidden(); /* oxlint-disable-line */ visible()',
    'visible(); /* oxlint-disable-next-line */ hidden(); /* oxlint-disable-next-line */ hidden();\nhidden()',
    'hidden() /* oxlint-disable-line */\nvisible()',
    'visible()\nhidden() // eslint-disable-line demo/check, other -- reason\nvisible()',
    '// oxlint-disable-next-line demo/check\nhidden()\nvisible()',
    '/* eslint-disable */\nhidden()\n/* eslint-enable demo/check */\nhidden()\n/* eslint-enable */\nvisible()',
    '/* oxlint-disable demo/check */ hidden(); /* oxlint-enable */ hidden(); /* oxlint-enable demo/check */ visible()',
    '// oxlint-disable other/check\nvisible()\n// oxlint-disable demo/check\nhidden()',
    'visible()',
  ],
  invalid: [],
})

run({
  name: 'independent rule suppression lookups in reverse order',
  rule: defineTypedRule({
    create({ sourceCode }) {
      return {
        Program(node) {
          const states = node.body
            .toReversed()
            .map(statement =>
              ['demo/a', 'demo/b', 'demo/c'].map(id =>
                isRuleDisabledAt(sourceCode, statement, id),
              ),
            )

          assert.deepEqual(states, [
            [false, false, false],
            [false, true, false],
            [true, true, true],
            [true, true, false],
            [false, false, false],
          ])
        },
      }
    },
  }),
  valid: [
    'a(); /* oxlint-disable demo/a, demo/b */ b(); /* oxlint-disable */ c(); /* oxlint-enable demo/a */ /* oxlint-enable */ d(); /* oxlint-enable demo/b */ e()',
  ],
  invalid: [],
})

run({
  name: 'source line boundaries',
  rule: defineTypedRule({
    create({ sourceCode, settings }) {
      return {
        Program({ body }) {
          const left = body[0]
          const right = body.at(-1)

          assert.ok(left && right)
          const single = isNodeOnSingleLine(left)
          const gap = getLinesBetween(left, right)

          expectTypeOf(single).toEqualTypeOf<boolean>()
          expectTypeOf(gap).toEqualTypeOf<number>()
          assert.equal(single, settings['single'])
          assert.equal(gap, settings['gap'])
          assert.equal(
            getLinesBetween(left, right, sourceCode),
            settings['blank'],
          )
          assert.equal(getLinesBetween(right, left), 0)
          assert.equal(getLinesBetween(left, left, sourceCode), 0)
        },
      }
    },
  }),
  valid: [
    { code: 'a(); b()', settings: { single: true, gap: 0, blank: 0 } },
    { code: 'a();\nb()', settings: { single: true, gap: 0, blank: 0 } },
    {
      code: 'a(\n  x\n);\n\n// note\nc();\n  \t\nb(\n)',
      settings: { single: false, gap: 4, blank: 2 },
    },
    {
      code: 'a<T>();\r\n\r\nb()',
      filename: 'lines.ts',
      settings: { single: true, gap: 1, blank: 1 },
    },
  ],
  invalid: [],
})

const guide = readFileSync(
  new URL('../../docs/source-code.md', import.meta.url),
  'utf8',
)
const directiveExample = guide
  .split('## `isRuleDisabledAt(')[1]
  ?.split(/```js\r?\n/u)[1]
  ?.split('```')[0]

assert.ok(directiveExample)
run({
  name: 'rule suppression example from the source code guide',
  rule: defineTypedRule({
    create({ sourceCode }) {
      return {
        Program({ body }) {
          const disabled = body.filter(node =>
            isRuleDisabledAt(sourceCode, node, 'demo/check'),
          )

          assert.deepEqual(
            disabled.map(node => sourceCode.getText(node)),
            ['first()', 'fourth()', 'fifth()'],
          )
        },
      }
    },
  }),
  valid: [directiveExample],
  invalid: [],
})
