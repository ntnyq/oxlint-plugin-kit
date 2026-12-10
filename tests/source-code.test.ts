import assert from 'node:assert/strict'
import type { ESTree, Fix } from '@oxlint/plugins'
import { expectTypeOf } from 'vitest'
import {
  defineTypedRule,
  getDeclarationJsdoc,
  getFunctionHeadLocation,
  getLintDirectives,
  getParenthesizedRange,
  isComment,
  isPunctuator,
  removeCommaSeparatedItem,
  removeImportSpecifier,
  removeSeparatedItem,
  unwrapExpression,
} from '../src'
import { run } from '../src/vitest-tester'

run({
  name: 'source-code-utilities',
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
          ])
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
            ],
          )
          assert.equal(problems.length, 1)
          assert.deepEqual(
            sourceCode.tokensAndComments
              .filter(isComment)
              .map(comment => comment.type),
            ['Shebang', 'Line', 'Block', 'Block'],
          )
        },
      }
    },
  }),
  config: { languageOptions: { parserOptions: { lang: 'ts' } } },
  valid: [
    '#!/usr/bin/env node\n' +
      'async function foo<T extends () => number>(x: T) { return x() }\n' +
      'const arrow = (x: number) => (x + 1)\n' +
      'const obj = { async ["read"]() {} }\n' +
      'const props = { named: function named() {}, anonymous: function() {}, get size() { return 0 }, set size(value) {} }\n' +
      'class Box { field = function() {}; static method() {} }\n' +
      '// oxlint-disable-next-line no-console, custom/rule -- reason\n' +
      'console.log(obj)\n' +
      '/* eslint-enable */\n' +
      '/* oxlint-disable-line\nno-console */',
  ],
  invalid: [],
})

run({
  name: 'declaration-jsdoc',
  rule: defineTypedRule({
    create({ sourceCode }) {
      return {
        FunctionDeclaration(node) {
          const docs = getDeclarationJsdoc(sourceCode, node)
          assert.equal(
            docs?.value.includes('Public function.'),
            node.id?.name === 'documented' ? true : undefined,
          )
        },
        ClassExpression(node) {
          assert.equal(
            getDeclarationJsdoc(sourceCode, node)?.value.includes(
              'Wrapped class.',
            ),
            true,
          )
        },
        ExportNamedDeclaration(node) {
          if (!node.declaration) {
            assert.equal(getDeclarationJsdoc(sourceCode, node), undefined)
          }
        },
      }
    },
  }),
  config: { languageOptions: { parserOptions: { lang: 'ts' } } },
  valid: [
    `
    /** @file This is a file description. */
    function local() {} /** This comment is on the preceding line. */
    function undocumented() {}
    /** Public function. */
    export function documented() {}
    /** Wrapped class. */
    export default ((class Box {}) as unknown)!
    /** Re-export. */
    export { parse } from 'parser'
  `,
  ],
  invalid: [],
})

run({
  name: 'jsdoc-inside-declaration-header',
  rule: defineTypedRule({
    create({ sourceCode }) {
      return {
        ClassDeclaration(node) {
          assert.match(
            getDeclarationJsdoc(sourceCode, node)?.value ?? '',
            /Client\./u,
          )
        },
        FunctionDeclaration(node) {
          assert.match(
            getDeclarationJsdoc(sourceCode, node)?.value ?? '',
            /Factory\./u,
          )
        },
      }
    },
  }),
  config: { languageOptions: { parserOptions: { lang: 'ts' } } },
  valid: [
    'export /** Factory. */ function create() {}',
    '@sealed /** Client. */ export class Client {}',
  ],
  invalid: [],
})

run({
  name: 'remove-comma-separated-item',
  rule: defineTypedRule({
    meta: {
      fixable: 'code',
      messages: { remove: 'Remove the item.' },
    },
    create({ report, sourceCode }) {
      function check(items: readonly (ESTree.Node | null)[]) {
        const item = items.find(candidate => {
          if (!candidate) {
            return false
          }
          const expression = unwrapExpression(candidate)
          return (
            (expression.type === 'Identifier' &&
              expression.name === 'target') ||
            (expression.type === 'TSTypeParameter' &&
              expression.name.name === 'target') ||
            (expression.type === 'TSTypeReference' &&
              expression.typeName.type === 'Identifier' &&
              expression.typeName.name === 'target') ||
            (expression.type === 'TSInterfaceHeritage' &&
              expression.expression.type === 'Identifier' &&
              expression.expression.name === 'target') ||
            (expression.type === 'ImportSpecifier' &&
              expression.local.name === 'target') ||
            (expression.type === 'BinaryExpression' &&
              sourceCode.getText(expression).startsWith('target'))
          )
        })
        if (item) {
          report({
            node: item,
            messageId: 'remove',
            fix: fixer =>
              removeCommaSeparatedItem(fixer, sourceCode, item, items),
          })
        }
      }

      return {
        CallExpression(node) {
          check(node.arguments)
        },
        ArrayExpression(node) {
          check(node.elements)
        },
        SequenceExpression(node) {
          check(node.expressions)
        },
        ArrowFunctionExpression(node) {
          check(node.params)
        },
        FunctionExpression(node) {
          check(node.params)
        },
        TSTypeParameterDeclaration(node) {
          check(node.params)
        },
        TSTypeParameterInstantiation(node) {
          check(node.params)
        },
        TSInterfaceDeclaration(node) {
          check(node.extends)
        },
        ImportDeclaration(node) {
          check(node.specifiers)
        },
      }
    },
  }),
  config: { languageOptions: { parserOptions: { lang: 'ts' } } },
  valid: ['fn(keep)'],
  invalid: [
    {
      code: 'fn(target /* keep */,other)',
      output: 'fn( /* keep */other)',
      errors: 1,
    },
    {
      code: 'fn(first, /* keep */ target)',
      output: 'fn(first /* keep */ )',
      errors: 1,
    },
    { code: 'fn(first,target,last)', output: 'fn(first,last)', errors: 1 },
    { code: 'fn(first,target,)', output: 'fn(first,)', errors: 1 },
    { code: 'fn((target))', output: 'fn()', errors: 1 },
    {
      code: 'const value = ((target), keep)',
      output: 'const value = ( keep)',
      errors: 1,
    },
    {
      code: 'const value = (keep, (target))',
      output: 'const value = (keep )',
      errors: 1,
    },
    {
      code: 'const value = ((/* keep */ target), keep)',
      output: null,
      errors: 1,
    },
    { code: 'fn((/* keep */ target))', output: null, errors: 1 },
    { code: 'fn(target + /* keep */ 1,other)', output: null, errors: 1 },
    { code: '[,target]', output: '[,]', errors: 1 },
    { code: '[target,,last]', output: '[,last]', errors: 1 },
    { code: '(target) => 0', output: '() => 0', errors: 1 },
    { code: 'target => 0', output: null, errors: 1 },
    { code: 'type Box<target> = number', output: null, errors: 1 },
    { code: 'type Box<target,> = number', output: null, errors: 1 },
    { code: 'type Box<target, T> = T', output: 'type Box< T> = T', errors: 1 },
    {
      filename: 'arrow.tsx',
      code: 'const fn = <T, target>() => 1',
      output: 'const fn = <T, >() => 1',
      errors: 1,
    },
    {
      filename: 'arrow.tsx',
      code: 'const fn = <target, T>() => 1',
      output: null,
      errors: 1,
    },
    {
      filename: 'arrow.tsx',
      code: 'const fn = <target, T,>() => 1',
      output: 'const fn = < T,>() => 1',
      errors: 1,
    },
    { code: 'type Box = List<target>', output: null, errors: 1 },
    { code: 'interface Box extends target {}', output: null, errors: 1 },
    {
      code: 'import keep, { target /* keep */ } from "module"',
      output: 'import keep, {  /* keep */ } from "module"',
      errors: 1,
    },
    { code: '({ set item(target) {} })', output: null, errors: 1 },
    { code: 'class Box { set item(target) {} }', output: null, errors: 1 },
  ],
})

run({
  name: 'remove-import-specifier',
  rule: defineTypedRule({
    meta: {
      fixable: 'code',
      messages: { remove: 'Remove the import binding.' },
    },
    create({ report, settings, sourceCode }) {
      return {
        ImportDeclaration(node) {
          const specifier = node.specifiers.find(
            candidate => candidate.local.name === 'target',
          )
          if (specifier) {
            report({
              node: specifier,
              messageId: 'remove',
              fix(fixer) {
                const options = settings['removeSideEffects']
                  ? { preserveSideEffects: false }
                  : undefined
                const fix = removeImportSpecifier(
                  fixer,
                  sourceCode,
                  specifier,
                  options,
                )
                expectTypeOf(fix).toEqualTypeOf<Fix[] | undefined>()
                return fix
              },
            })
          }
        },
      }
    },
  }),
  config: { languageOptions: { parserOptions: { lang: 'ts' } } },
  valid: ["import 'pkg'", "import { keep } from 'pkg'"],
  invalid: [
    {
      code: "import {target,keep} from 'pkg'",
      output: "import {keep} from 'pkg'",
      errors: 1,
    },
    {
      code: "import target, * as keep from 'pkg'",
      output: "import  * as keep from 'pkg'",
      errors: 1,
    },
    {
      code: "import keep, * as target from 'pkg'",
      output: "import keep  from 'pkg'",
      errors: 1,
    },
    {
      code: "import keep, { target, } from 'pkg'",
      output: "import keep from 'pkg'",
      errors: 1,
    },
    {
      code: "import { target /* keep */, other } from 'pkg'",
      output: "import {  /* keep */ other } from 'pkg'",
      errors: 1,
    },
    {
      code: "import { target } from 'pkg'",
      output: "import 'pkg'",
      errors: 1,
    },
    {
      code: "import* as target from'pkg';",
      output: "import 'pkg';",
      errors: 1,
    },
    {
      code: "import target from /* keep */ './data.json' with { type: 'json' }; // keep",
      output: "import /* keep */ './data.json' with { type: 'json' }; // keep",
      errors: 1,
    },
    {
      code: "import target from 'pkg'",
      output: 'export {};',
      settings: { removeSideEffects: true },
      errors: 1,
    },
    {
      code: "import type { target } from 'pkg'",
      output: 'export {};',
      errors: 1,
    },
    {
      code: "run()\nimport type { target } from 'pkg'\n[0].map(run)",
      output: 'run()\nexport {};\n[0].map(run)',
      errors: 1,
    },
    {
      code: "export {}; run()\nimport type { target } from 'pkg'\n[0].map(run)",
      output: 'export {}; run()\n;\n[0].map(run)',
      errors: 1,
    },
    {
      code: "import type { target } from 'pkg'\nimport type Other from 'other'",
      output: "\nimport type Other from 'other'",
      errors: 1,
    },
    {
      code: "import type { target } from 'pkg'\nexport type Other = string",
      output: '\nexport type Other = string',
      errors: 1,
    },
    {
      filename: 'global.d.ts',
      code: "import type { target } from 'pkg'\nexport as namespace Library",
      output: 'export {};\nexport as namespace Library',
      errors: 1,
    },
    {
      code: "import {type target,keep} from 'pkg'",
      output: "import {keep} from 'pkg'",
      errors: 1,
    },
    {
      code: "import { type keep, target } from 'pkg'",
      output: null,
      errors: 1,
    },
    {
      code: "import { type target } from 'pkg'",
      output: null,
      errors: 1,
    },
    {
      code: "import { target /* keep */ } from 'pkg'",
      output: null,
      errors: 1,
    },
    {
      code: "import type { target /* keep */ } from 'pkg'",
      output: null,
      errors: 1,
    },
    {
      code: "// @ts-expect-error Missing declaration\n\nimport type { target } from 'missing'\nexport {};",
      output: null,
      errors: 1,
    },
    {
      code: "/** @ts-ignore */\n// Keep the import when this directive targets it.\nimport type { target } from 'missing'",
      output: null,
      errors: 1,
    },
    {
      code: "// This comment mentions @ts-expect-error.\nimport type { target } from 'pkg'",
      output: '// This comment mentions @ts-expect-error.\nexport {};',
      errors: 1,
    },
    {
      code: "import source target from './module.wasm';",
      output: null,
      errors: 1,
    },
    {
      code: "import defer * as target from 'pkg';",
      output: null,
      errors: 1,
    },
  ],
})

run({
  name: 'remove-imports-preserves-module-status',
  rule: defineTypedRule({
    meta: { fixable: 'code' },
    create({ sourceCode, report }) {
      return {
        Program(node) {
          assert.equal(node.sourceType, 'module')
          assert.ok(
            node.body.every(
              statement =>
                statement.type !== 'ExpressionStatement' ||
                statement.directive !== 'use client',
            ),
          )
        },
        ImportDeclaration(node) {
          for (const specifier of node.specifiers) {
            report({
              node: specifier,
              message: 'Remove this import.',
              fix: fixer => removeImportSpecifier(fixer, sourceCode, specifier),
            })
          }
        },
      }
    },
  }),
  config: {
    languageOptions: {
      sourceType: 'unambiguous',
      parserOptions: { lang: 'ts' },
    },
    recursive: true,
  },
  valid: ['export {};\nconst local = 1'],
  invalid: [
    {
      code: "import type A from 'a'\nimport type B from 'b'\nconst local = 1",
      output: '\nexport {};\nconst local = 1',
      errors: 2,
    },
    {
      code: "'use strict';\nimport type A from 'a'\nimport type B from 'b'\n'use client';\nexport {};",
      output: "'use strict';\n\n;\n'use client';\nexport {};",
      errors: 2,
    },
  ],
})

run({
  name: 'remove-separated-item',
  rule: defineTypedRule({
    meta: {
      fixable: 'code',
      messages: { remove: 'Remove the argument.' },
    },
    create({ report, sourceCode }) {
      return {
        CallExpression(node) {
          const item = node.arguments.find(argument =>
            sourceCode.getText(argument).startsWith('target'),
          )
          if (!item) {
            return
          }

          const after = sourceCode.getTokenAfter(item)
          const before = sourceCode.getTokenBefore(item)
          const separator = isPunctuator(after, ',')
            ? after
            : isPunctuator(before, ',')
              ? before
              : undefined

          report({
            node: item,
            messageId: 'remove',
            fix: fixer =>
              removeSeparatedItem(fixer, sourceCode, item, separator),
          })
        },
      }
    },
  }),
  valid: ['fn(keep)'],
  invalid: [
    {
      code: 'fn(target /* keep */, other)',
      output: 'fn( /* keep */ other)',
      errors: 1,
    },
    {
      code: 'fn(first, /* keep */ target)',
      output: 'fn(first /* keep */ )',
      errors: 1,
    },
    { code: 'fn(target)', output: 'fn()', errors: 1 },
    { code: 'fn(target + /* keep */ 1, other)', output: null, errors: 1 },
  ],
})

run({
  name: 'grouping-parentheses',
  rule: defineTypedRule({
    create({ settings, sourceCode }) {
      const ranges: string[] = []
      return {
        Identifier(node) {
          if (node.name === 'target') {
            const [start, end] = getParenthesizedRange(sourceCode, node)
            ranges.push(sourceCode.text.slice(start, end))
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
        ],
      },
    },
  ],
  invalid: [],
})
