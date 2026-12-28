import assert from 'node:assert/strict'
import { expectTypeOf } from 'vitest'
import type {
  StaticObject,
  StaticObjectProperty,
  NodeOfType,
} from '../../../src'
import {
  defineTypedRule,
  getStaticObject,
  getStaticObjectProperty,
} from '../../../src'
import { run } from '../../../src/tester/vitest'

run({
  name: 'static object properties',
  rule: defineTypedRule({
    create({ sourceCode, settings }) {
      return {
        ExpressionStatement({ expression }) {
          const object = getStaticObject(expression, sourceCode)

          expectTypeOf(object).toEqualTypeOf<StaticObject | undefined>()
          assert.equal(object?.complete, settings['complete'])
          assert.equal(
            getStaticObjectProperty(object, 'absent').kind,
            object?.complete ? 'missing' : 'unknown',
          )
          const field = getStaticObjectProperty(object, 'x')

          expectTypeOf(field).toEqualTypeOf<StaticObjectProperty>()
          assert.equal(field.kind, settings['field'] ? 'known' : 'unknown')

          if (field.kind === 'known') {
            expectTypeOf(field.property).toEqualTypeOf<NodeOfType<'Property'>>()
            assert.equal(sourceCode.getText(field.property), settings['field'])
          }

          if (settings['plain']) {
            assert.equal(getStaticObject(expression)?.complete, true)
          }
        },
      }
    },
  }),
  valid: [
    {
      code: '({x: 1, ...{x: make()}});',
      settings: { complete: true, field: 'x: make()', plain: true },
    },
    {
      code: "const key = 'x'; const o = { [key]: 1 } as const; o;",
      filename: 'options.ts',
      settings: { complete: true, field: '[key]: 1' },
    },
    { code: '({x: 1, ...other, y: 2});', settings: { complete: false } },
    {
      code: '({x: 1, ...{...other, x: 3}});',
      settings: { complete: false, field: 'x: 3' },
    },
    { code: '({x: 1, [key]: 2});', settings: { complete: false } },
    { code: '({[key]: 1, x});', settings: { complete: false, field: 'x' } },
    {
      code: '({x: 1, ...{[key]: 2, y: 3}});',
      settings: { complete: false },
    },
    {
      code: 'const defaults = {x: 1}; ({...other, ...defaults});',
      settings: { complete: false, field: 'x: 1' },
    },
    {
      name: 'accepts exactly the property budget including the spread itself',
      code: '({...{' + 'a:1,'.repeat(1022) + 'x: 1}});',
      settings: { complete: true, field: 'x: 1' },
    },
    "const key = '__proto__'; ({ [key]: other });",
    '({ get x() { return 1 } });',
    '({ set x(v) {} });',
    '({ __proto__: other });',
    'dynamic;',
    {
      name: 'deep spread preserves later properties',
      code: '(' + '{...'.repeat(257) + '{}' + '}'.repeat(256) + ', x: 2});',
      settings: { complete: false, field: 'x: 2' },
    },
    {
      name: 'spreads share a property budget',
      code:
        '({...{'
        + 'a:1,'.repeat(600)
        + '}, ...{'
        + 'b:2,'.repeat(600)
        + '}, x});',
      settings: { complete: false, field: 'x' },
    },
    { code: '({' + 'a:1,'.repeat(1025) + '});', name: 'oversized object' },
  ],
  invalid: [],
})
