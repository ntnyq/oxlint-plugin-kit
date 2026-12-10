import assert from 'node:assert/strict'
import { defineTypedRule, getStaticPropertyName, isNodeOfType } from '../../src'
import { run } from '../../src/tester/vitest'

run({
  name: 'static-property-names',
  rule: defineTypedRule({
    create({ settings }) {
      return {
        MemberExpression(node) {
          assert.equal(getStaticPropertyName(node), settings['property'])
        },
      }
    },
  }),
  valid: [
    { code: "object['read' + 'File'];", settings: { property: 'readFile' } },
    { code: 'object.name;', settings: { property: 'name' } },
    { code: 'object["name"];', settings: { property: 'name' } },
    'object[key];',
    { code: 'object[-1];', settings: { property: '-1' } },
    { code: 'object[void 0];', settings: { property: 'undefined' } },
    'object[/name/];',
    'class Box { #value; read() { return this.#value } }',
  ],
  invalid: [],
})

run({
  name: 'object and class property names',
  rule: defineTypedRule({
    create() {
      const names: (string | undefined)[] = []

      function collect(node: Parameters<typeof getStaticPropertyName>[0]) {
        names.push(getStaticPropertyName(node))
      }

      return {
        Property: collect,
        PropertyDefinition: collect,
        MethodDefinition: collect,
        AccessorProperty: collect,
        'Program:exit'() {
          assert.deepEqual(names, [
            'title',
            'undefined',
            undefined,
            undefined,
            'field',
            'value',
            'method',
          ])
        },
      }
    },
  }),
  config: { languageOptions: { parserOptions: { lang: 'ts' } } },
  valid: [
    `
      const options = { title: 0, [void 0]: 1, [unknown]: 2 }
      class Box {
        #secret = 0;
        ['field'] = 1;
        accessor value = 0;
        ['method']() {}
      }
    `,
  ],
  invalid: [],
})

run({
  name: 'scope-aware-static-property-names',
  rule: defineTypedRule({
    create({ sourceCode }) {
      const properties: (string | undefined)[] = []

      return {
        MemberExpression(node) {
          properties.push(getStaticPropertyName(node, sourceCode))
          assert.equal(getStaticPropertyName(node), undefined)
        },
        'Program:exit'() {
          assert.deepEqual(properties, ['run', '-1', undefined])
        },
      }
    },
  }),
  config: { languageOptions: { parserOptions: { lang: 'ts' } } },
  valid: [
    `
      const prefix = 'r', key = prefix + 'un'
      api[key];
      { const key = -1; api[key] }
      const shadow = (key) => { api[key] }
    `,
  ],
  invalid: [],
})

run({
  name: 'static property name as an array callback',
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
        },
      }
    },
  }),
  valid: ["const key = 'second'; [object['first'], object[key]]"],
  invalid: [],
})
