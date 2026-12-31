import assert from 'node:assert/strict'
import type { ESTree } from '@oxlint/plugins'
import { expectTypeOf } from 'vitest'
import {
  defineTypedRule,
  getDecoratorName,
  getNodeDecorators,
} from '../../../src'
import { run } from '../../../src/tester/vitest'

run({
  name: 'qualified decorator names',
  rule: defineTypedRule({
    create({ sourceCode, settings }) {
      return {
        ClassDeclaration(node) {
          const decorators = getNodeDecorators(node)

          expectTypeOf(decorators).toEqualTypeOf<readonly ESTree.Decorator[]>()
          assert.equal(decorators.length, 1)

          const [decorator] = decorators

          assert.ok(decorator)
          assert.equal(decorator, node.decorators[0])

          const name = getDecoratorName(decorator, sourceCode)

          expectTypeOf(name).toEqualTypeOf<string | undefined>()
          assert.equal(name, settings['name'])
          assert.equal(
            getDecoratorName(decorator),
            settings['scoped'] ? undefined : settings['name'],
          )
        },
      }
    },
  }),
  valid: [
    { code: '@sealed class A {}', settings: { name: 'sealed' } },
    { code: '@log("start") class A {}', settings: { name: 'log' } },
    {
      code: '@api.auth.required class A {}',
      settings: { name: 'api.auth.required' },
    },
    {
      code: '@api /* route */ .get("/") class A {}',
      settings: { name: 'api.get' },
    },
    {
      code: '@api.route<Path>() class A {}',
      filename: 'route.ts',
      settings: { name: 'api.route' },
    },
    {
      code: '@((api!.get as Route)()) class A {}',
      filename: 'route.ts',
      settings: { name: 'api.get' },
    },
    { code: "@(api['ge' + 't']) class A {}", settings: { name: 'api.get' } },
    {
      code: "const key = 'get'; @(api[key]()) class A {}",
      settings: { name: 'api.get', scoped: true },
    },
    '@(api[key]) class A {}',
    'const Outer = class { static #tag; method() { @(Outer.#tag) class Inner {} } }',
    "@(api['auth.get']) class A {}",
    "@(api['']) class A {}",
    '@(factory().route) class A {}',
    '@(factory()()) class A {}',
    '@(flag ? first : second) class A {}',
  ],
  invalid: [],
})

run({
  name: 'direct decorators in source order',
  rule: defineTypedRule({
    create({ report }) {
      function check(node: ESTree.Node) {
        const decorators = getNodeDecorators(node)

        if ('decorators' in node && node.decorators) {
          assert.deepEqual(decorators, node.decorators)
        }

        for (const decorator of decorators) {
          report({
            node: decorator,
            message: node.type + '.' + getDecoratorName(decorator),
          })
        }
      }

      return {
        Program: check,
        ClassDeclaration: check,
        ClassExpression: check,
        PropertyDefinition: check,
        MethodDefinition: check,
        AccessorProperty: check,
        TSParameterProperty: check,
        Identifier: check,
      }
    },
  }),
  valid: ['class Plain { field; method() {} }', 'const value = 1'],
  invalid: [
    {
      code: '@first\n@second()\nclass A {\n  @field x;\n  @api.log() run() {}\n  @track accessor y;\n}',
      errors: [
        { message: 'ClassDeclaration.first', line: 1 },
        { message: 'ClassDeclaration.second', line: 2 },
        { message: 'PropertyDefinition.field', line: 4 },
        { message: 'MethodDefinition.api.log', line: 5 },
        { message: 'AccessorProperty.track', line: 6 },
      ],
    },
    {
      code: 'const A = @sealed class {}',
      errors: [{ message: 'ClassExpression.sealed' }],
    },
    {
      code: 'class A { constructor(@inject public x: X, @optional y: Y) {} }',
      filename: 'params.ts',
      errors: [
        { message: 'TSParameterProperty.inject' },
        { message: 'Identifier.optional' },
      ],
    },
  ],
})
