import assert from 'node:assert/strict'
import { defineTypedRule, getStaticValue } from '../../../src'
import { evaluateScoped } from '../../../src/analysis/evaluate/scoped'
import { run } from '../../../src/tester/vitest'

run({
  name: 'scope-aware-static-evaluation',
  rule: defineTypedRule({
    create({ settings, sourceCode }) {
      const values: unknown[] = []

      return {
        ExpressionStatement({ expression }) {
          const value = evaluateScoped(expression, sourceCode)

          assert.deepEqual(getStaticValue(expression, sourceCode), value)
          assert.equal(getStaticValue(expression), undefined)
          values.push(value ?? null)
        },
        'Program:exit'() {
          assert.deepEqual(values, settings['values'])
        },
      }
    },
  }),
  config: { languageOptions: { parserOptions: { lang: 'ts' } } },
  valid: [
    {
      code: `
        import { unknown } from 'pkg'
        const prefix = 'r', key = prefix + 'un'
        const suffix = key as string
        const answer = true ? \`\${suffix}!\` : unknown
        answer;
        const missing = void 0
        missing === (void 0);
        let mutable = 1
        mutable;
        future;
        const future = 'future'
        const a = b, b = a
        b;
        unknown;
        const reassigned = 'before'
        reassigned += '!';
        reassigned;
        const { key: destructured } = { key: 'run' }
        destructured;
        function hoisted() { key; }
        switch (unknown) {
          case 0: const branch = 'only in case 0'; break
          case 1: branch;
        }
      `,
      settings: {
        values: [
          { value: 'run!' },
          { value: true },
          ...Array.from({ length: 9 }, () => null),
        ],
      },
    },
    {
      name: 'reuses shared const initializers within the step budget',
      code: [
        'const v0 = 1',
        ...Array.from(
          { length: 12 },
          (_, index) => `const v${index + 1} = v${index} + v${index}`,
        ),
        'export const result = v12',
        'result;',
      ].join('\n'),
      settings: { values: [{ value: 4096 }] },
    },
    {
      name: 'does not resolve a const through a with statement',
      code: "const key = 'outer'; with ({ key: 'inner' }) { key; } key;",
      languageOptions: { sourceType: 'script', parserOptions: { lang: 'js' } },
      settings: { values: [null, { value: 'outer' }] },
    },
  ],
  invalid: [],
})

run({
  name: 'scoped evaluation limits',
  rule: defineTypedRule({
    create({ sourceCode }) {
      return {
        ExpressionStatement({ expression }) {
          assert.equal(evaluateScoped(expression, sourceCode), undefined)
          assert.equal(getStaticValue(expression, sourceCode), undefined)
        },
      }
    },
  }),
  valid: [
    "const v0 = 'a';" +
      Array.from(
        { length: 30 },
        (_, i) => `const v${i + 1} = v${i} + v${i};`,
      ).join('') +
      'v30;',
    'const v0 = 2n;' +
      Array.from(
        { length: 20 },
        (_, i) => `const v${i + 1} = v${i} * v${i};`,
      ).join('') +
      'v20;',
    'const v0 = 1;' +
      Array.from({ length: 3000 }, (_, i) => `const v${i + 1} = v${i};`).join(
        '',
      ) +
      'v3000;',
  ],
  invalid: [],
})
