import assert from 'node:assert/strict'
import { defineTypedRule, hasSideEffect } from '../../src'
import { run } from '../../src/tester/vitest'

run({
  name: 'side-effects',
  rule: defineTypedRule({
    create({ settings }) {
      return {
        ExpressionStatement({ expression }) {
          assert.equal(hasSideEffect(expression), settings['effect'] ?? false)
        },
      }
    },
  }),
  config: { languageOptions: { parserOptions: { lang: 'ts' } } },
  valid: [
    '((42 as number) satisfies number)!;',
    'void 0;',
    { code: 'void work();', settings: { effect: true } },
    'false && work();',
    'true ? `a${2}` : work();',
    { code: '+1n;', settings: { effect: true } },
    "'read' + 'File';",
    '10 * 1000 + (true - null);',
    "'3' < 4n && 9n / 2n === 4n && (2 ** 3 | 1) == '9';",
    "(void 0) + '!';",
    { code: '1n + 1;', settings: { effect: true } },
    { code: '1n / 0n;', settings: { effect: true } },
    { code: '2n ** -1n;', settings: { effect: true } },
    { code: '2 * work();', settings: { effect: true } },
    { code: "'key' in 0;", settings: { effect: true } },
    { code: "object['read' + 'File'];", settings: { effect: true } },
    'typeof null;',
    { code: 'object?.name;', settings: { effect: true } },
    { code: 'object.name;', settings: { effect: true } },
    { code: 'object["name"];', settings: { effect: true } },
    { code: 'object[key];', settings: { effect: true } },
    { code: 'object[-1];', settings: { effect: true } },
    { code: 'object[/name/];', settings: { effect: true } },
    '(function () { return work() });',
    '[1, , () => work()];',
    { code: '[work()];', settings: { effect: true } },
    { code: '[...items];', settings: { effect: true } },
    '({ [`name`]: 1, get value() { return work() } });',
    { code: '({ [key]: 1 });', settings: { effect: true } },
    { code: '({ value: work() });', settings: { effect: true } },
    { code: '({ ...items });', settings: { effect: true } },
  ],
  invalid: [],
})
