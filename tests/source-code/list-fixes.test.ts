import type { ESTree, SourceCode } from '@oxlint/plugins'
import { expectTypeOf, it } from 'vitest'
import {
  defineTypedRule,
  isPunctuator,
  removeCommaSeparatedItem,
  removeSeparatedItem,
  unwrapExpression,
} from '../../src'
import type { FixSourceCode } from '../../src/source-code/list-fixes'
import { run } from '../../src/tester/vitest'

it('requires only the token and comment methods used by list fixes', () => {
  expectTypeOf<FixSourceCode>().toEqualTypeOf<
    Pick<SourceCode, 'getTokenBefore' | 'getTokenAfter' | 'getCommentsInside'>
  >()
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
            ((expression.type === 'TSInterfaceHeritage' ||
              expression.type === 'TSClassImplements') &&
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
        TSEmptyBodyFunctionExpression(node) {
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
        ClassDeclaration(node) {
          check(node.implements ?? [])
        },
        TSIndexSignature(node) {
          check(node.parameters)
        },
        TSMethodSignature(node) {
          check(node.params)
        },
        TSUnionType(node) {
          check(node.types)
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
      code: 'const fn = <T, target,>() => 1',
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
    {
      filename: 'arrow.tsx',
      code: 'const fn = <target, T extends string>() => 1',
      output: 'const fn = < T extends string>() => 1',
      errors: 1,
    },
    {
      filename: 'arrow.tsx',
      code: 'const fn = <target, T = string>() => 1',
      output: 'const fn = < T = string>() => 1',
      errors: 1,
    },
    { code: 'type Box = List<target>', output: null, errors: 1 },
    { code: 'type Box = target | Other', output: null, errors: 1 },
    { code: 'type Box = Other | target', output: null, errors: 1 },
    { code: 'interface Box extends target {}', output: null, errors: 1 },
    { code: 'class Box implements target {}', output: null, errors: 1 },
    {
      code: 'interface Box { [target: string]: number }',
      output: null,
      errors: 1,
    },
    {
      code: 'interface Box { set item(target: number) }',
      output: null,
      errors: 1,
    },
    {
      code: 'import keep, { target /* keep */ } from "module"',
      output: 'import keep, {  /* keep */ } from "module"',
      errors: 1,
    },
    { code: '({ set item(target) {} })', output: null, errors: 1 },
    { code: 'class Box { set item(target) {} }', output: null, errors: 1 },
    {
      code: 'abstract class Box { abstract set item(target: number); }',
      output: null,
      errors: 1,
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
    create({ report, settings, sourceCode }) {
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
          const candidates = settings['nonAdjacent']
            ? [sourceCode.getLastToken(node, token => isPunctuator(token, ','))]
            : [after, before]
          const separator = candidates.find(token => isPunctuator(token, ','))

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
    {
      code: 'fn(target, middle, last)',
      output: null,
      settings: { nonAdjacent: true },
      errors: 1,
    },
    { code: 'fn(target + /* keep */ 1, other)', output: null, errors: 1 },
  ],
})
