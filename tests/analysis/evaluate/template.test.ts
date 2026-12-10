import assert from 'node:assert/strict'
import { defineTypedRule } from '../../../src'
import { evaluate } from '../../../src/analysis/evaluate/expression'
import { getTemplateValue } from '../../../src/analysis/evaluate/template'
import { run } from '../../../src/tester/vitest'

run({
  name: 'template-values',
  rule: defineTypedRule({
    create({ settings, sourceCode }) {
      const maxLength = settings['maxLength']

      assert(maxLength === undefined || typeof maxLength === 'number')

      return {
        TemplateLiteral(node) {
          const evaluated: string[] = []
          const result = getTemplateValue(
            node,
            substitution => {
              evaluated.push(sourceCode.getText(substitution))

              return evaluate(substitution)
            },
            maxLength,
          )

          assert.deepEqual(result, settings['expected'])

          if (settings['evaluated'] !== undefined) {
            assert.deepEqual(evaluated, settings['evaluated'])
          }
        },
      }
    },
  }),
  valid: [
    { code: '``;', settings: { maxLength: 0, expected: { value: '' } } },
    { code: '`${""}`;', settings: { maxLength: 0, expected: { value: '' } } },
    { code: '`x`;', settings: { maxLength: 0 } },
    {
      code: '`first\\nsecond`;',
      settings: { expected: { value: 'first\nsecond' } },
    },
    {
      code: '`a${2}${false}${null}${void 0}b`;',
      settings: { expected: { value: 'a2falsenullundefinedb' } },
    },
    {
      code: '`${1n}:${-0}`;',
      settings: { expected: { value: '1:0' } },
    },
    '`hello ${unknown}`;',
    {
      code: '`${1}${unknown}${3}`;',
      settings: { evaluated: ['1', 'unknown'] },
    },
    'tag`\\xZZ`;',
    {
      code: 'tag`ok${1}\\xZZ${2}`;',
      settings: { evaluated: ['1'] },
    },
    {
      code: '`a${2}b`;',
      settings: { maxLength: 3, expected: { value: 'a2b' } },
    },
    { code: '`a${2}b`;', settings: { maxLength: 2 } },
    {
      code: '`\\u{1F600}`;',
      settings: { maxLength: 2, expected: { value: '😀' } },
    },
    { code: '`\\u{1F600}`;', settings: { maxLength: 1 } },
    {
      code: '`${12}${3}`;',
      settings: { maxLength: 1, evaluated: ['12'] },
    },
  ],
  invalid: [],
})
