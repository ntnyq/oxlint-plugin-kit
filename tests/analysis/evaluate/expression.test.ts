import assert from 'node:assert/strict'
import { defineTypedRule } from '../../../src'
import { evaluate } from '../../../src/analysis/evaluate/expression'
import {
  MAX_SCOPED_STEPS,
  MAX_SCOPED_STRING_LENGTH,
} from '../../../src/analysis/evaluate/limits'
import type { StaticValue } from '../../../src/analysis/evaluate/types'
import { run } from '../../../src/tester/vitest'

run({
  name: 'evaluate-expression',
  rule: defineTypedRule({
    create({ settings }) {
      return {
        ExpressionStatement({ expression }) {
          assert.deepEqual(
            evaluate(expression),
            settings['known'] ? { value: settings['value'] } : undefined,
          )
        },
      }
    },
  }),
  config: { languageOptions: { parserOptions: { lang: 'ts' } } },
  valid: [
    {
      code: '((42 as number) satisfies number)!;',
      settings: { known: true, value: 42 },
    },
    { code: 'void 0;', settings: { known: true } },
    'void work();',
    'unknown;',
    '/name/;',
    'tag`name`;',
    {
      code: 'false && work();',
      settings: { known: true, value: false },
    },
    {
      code: 'true ? `a${2}` : work();',
      settings: { known: true, value: 'a2' },
    },
    '+1n;',
    {
      code: "'read' + 'File';",
      settings: { known: true, value: 'readFile' },
    },
    {
      code: '10 * 1000 + (true - null);',
      settings: { known: true, value: 10001 },
    },
    {
      code: "'3' < 4n && 9n / 2n === 4n && (2 ** 3 | 1) == '9';",
      settings: { known: true, value: true },
    },
    {
      code: "(void 0) + '!';",
      settings: { known: true, value: 'undefined!' },
    },
    '1n + 1;',
    '1n / 0n;',
    '2n ** -1n;',
    '2 * work();',
    'work() * 2;',
    "'key' in 0;",
    "object['read' + 'File'];",
    {
      code: 'typeof null;',
      settings: { known: true, value: 'object' },
    },
    'object?.name;',
    'object.name;',
    'object["name"];',
    'object[key];',
    'object[-1];',
    'object[/name/];',
    '[1, , () => work()];',
    '[...items];',
    '({ [`name`]: 1, get value() { return work() } });',
    '({ [key]: 1 });',
  ],
  invalid: [],
})

const identifierValues = new Map<string, StaticValue>([
  ['left', { value: 2 }],
  ['right', { value: 3 }],
  ['missing', { value: undefined }],
  ['long', { value: 'a'.repeat(MAX_SCOPED_STRING_LENGTH) }],
])

run({
  name: 'evaluate-expression-with-scope',
  rule: defineTypedRule({
    create({ settings }) {
      const remaining = settings['remaining'] ?? MAX_SCOPED_STEPS

      assert(typeof remaining === 'number')

      return {
        ExpressionStatement({ expression }) {
          const resolved: string[] = []
          const result = evaluate(expression, {
            remaining,
            resolveIdentifier({ name }) {
              resolved.push(name)

              return identifierValues.get(name)
            },
          })

          assert.deepEqual(result, settings['expected'])
          assert.deepEqual(resolved, settings['resolved'])
        },
      }
    },
  }),
  valid: [
    { code: 'left;', settings: { remaining: 0, resolved: [] } },
    { code: 'unknown * right;', settings: { resolved: ['unknown', 'right'] } },
    { code: 'left * unknown;', settings: { resolved: ['left', 'unknown'] } },
    {
      code: '-left + right;',
      settings: {
        remaining: 4,
        expected: { value: 1 },
        resolved: ['left', 'right'],
      },
    },
    {
      code: '-left + right;',
      settings: { remaining: 3, resolved: ['left'] },
    },
    {
      code: 'missing ?? right;',
      settings: { expected: { value: 3 }, resolved: ['missing', 'right'] },
    },
    {
      code: 'left || right;',
      settings: { remaining: 2, expected: { value: 2 }, resolved: ['left'] },
    },
    {
      code: 'left ? right : missing;',
      settings: { expected: { value: 3 }, resolved: ['left', 'right'] },
    },
    {
      code: '`${left}:${right}`;',
      settings: { expected: { value: '2:3' }, resolved: ['left', 'right'] },
    },
    {
      code: '`${long}${left}${right}`;',
      settings: { resolved: ['long', 'left'] },
    },
    { code: 'left in right;', settings: { resolved: [] } },
    { code: 'left instanceof right;', settings: { resolved: [] } },
  ],
  invalid: [],
})
