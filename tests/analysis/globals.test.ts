import assert from 'node:assert/strict'
import { defineTypedRule, getGlobalName, isGlobalIdentifier } from '../../src'
import { MAX_EVALUATION_DEPTH } from '../../src/analysis/evaluate/limits'
import { run } from '../../src/tester/vitest'

run({
  name: 'global references',
  rule: defineTypedRule({
    create({ sourceCode, settings }) {
      return {
        MemberExpression(node) {
          if (!node.computed) {
            assert.equal(
              isGlobalIdentifier(node.property, sourceCode, undefined, {
                allowUnresolved: true,
              }),
              false,
            )
          }
        },
        ExpressionStatement({ expression }) {
          const options = {
            allowUnresolved: true,
            globalObjects: ['self', 'globalThis', 'window'],
          }

          assert.equal(getGlobalName(expression, sourceCode), settings['name'])
          assert.equal(
            getGlobalName(expression, sourceCode, options),
            settings['loose'] ?? settings['name'],
          )
          assert.equal(
            isGlobalIdentifier(expression, sourceCode, 'fetch'),
            !!settings['direct'],
          )
        },
      }
    },
  }),
  config: {
    languageOptions: {
      globals: {
        fetch: 'readonly',
        window: 'readonly',
        globalThis: 'readonly',
      },
    },
  },
  valid: [
    { code: 'fetch;', settings: { name: 'fetch', direct: true } },
    { code: 'unknownAPI;', settings: { loose: 'unknownAPI' } },
    { code: 'self.fetch;', settings: { loose: 'fetch' } },
    {
      code: "const key = 'fetch'; window?.[key];",
      settings: { name: 'fetch' },
    },
    {
      code: 'const {fetch: req} = globalThis; const fn = req; fn; fn;',
      settings: { name: 'fetch' },
    },
    { code: 'const req = fetch; req;', settings: { name: 'fetch' } },
    {
      name: 'stops following global aliases beyond the depth limit',
      code:
        'const a0 = fetch; '
        + Array.from(
          { length: MAX_EVALUATION_DEPTH },
          (_, i) => `const a${i + 1} = a${i};`,
        ).join(' ')
        + ` a${MAX_EVALUATION_DEPTH};`,
    },
    'function f(fetch) { fetch; }',
    'function f(window) { window.fetch; }',
    "import {fetch} from 'pkg'; fetch;",
    'const req = fetch; req = other; req;',
    'window[key];',
    'const {fetch: req} = client; req;',
    'const [req] = window; req;',
    'const {fetch: req = fallback} = globalThis; req;',
  ],
  invalid: [],
})
