import assert from 'node:assert/strict'
import { defineTypedRule, getNodeRangeWithComments } from '../../src'
import type { NodeRangeWithCommentsOptions } from '../../src'
import { run } from '../../src/tester/vitest'

run({
  name: 'comment range boundaries',
  rule: defineTypedRule({
    create({ sourceCode }) {
      return {
        Identifier(node) {
          if (node.name !== 'value') {
            return
          }

          function read(options?: NodeRangeWithCommentsOptions) {
            return sourceCode.text.slice(
              ...getNodeRangeWithComments(sourceCode, node, options),
            )
          }

          assert.equal(read(), '// note\nvalue')
          assert.equal(read({ includeLeadingComments: false }), 'value')
          assert.equal(
            read({ includeTrailingComments: true }),
            '// note\nvalue /* end */',
          )
        },
      }
    },
  }),
  valid: [
    'previous(); // previous\n// note\nvalue /* end */\n// next',
    'previous(); /* one */ /* two */\n// note\nvalue /* end */',
    '// header\n\n// note\nvalue /* end */',
    '/* @license MIT */\n// note\nvalue /* end */',
    '// eslint-disable no-alert\n// note\nvalue /* end */',
    '/* reason\n * @ts-expect-error */\n// note\nvalue /* end */',
    '/// @ts-ignore:reason\n// note\nvalue /* end */',
    '/// <reference types="node" />\n// note\nvalue /* end */',
    '/// <reference path="./types.d.ts" />\n// note\nvalue /* end */',
    '/// <amd-module name="module" />\n// note\nvalue /* end */',
    '/// @ts-check\n// note\nvalue /* end */',
    '/// @ts-nocheck\n// note\nvalue /* end */',
    '/* eslint no-debugger: "off" */\n// note\nvalue /* end */',
    '/* oxlint no-debugger: "off" */\n// note\nvalue /* end */',
    '/* eslint-env browser */\n// note\nvalue /* end */',
    '/* global foo */\n// note\nvalue /* end */',
    '/* exported foo */\n// note\nvalue /* end */',
    '/* eslint "@demo/check": "error" */\n// note\nvalue /* end */',
    '/* globals foo, bar */\n// note\nvalue /* end */',
    '// @ts-ignore123\n// note\nvalue /* end */',
    '// @ts-ignore\n// note\nvalue /* end */',
    '#!/usr/bin/env node\n// note\nvalue /* end */',
  ],
  invalid: [],
})

run({
  name: 'comment range around grouped arguments',
  rule: defineTypedRule({
    create({ sourceCode }) {
      return {
        CallExpression(node) {
          const argument = node.arguments[0]!
          const range = getNodeRangeWithComments(sourceCode, argument, {
            includeParentheses: true,
            includeTrailingComments: true,
            isBoundary: comment => comment.value.includes('#region'),
          })

          assert.equal(
            sourceCode.text.slice(...range),
            '/* note */ ((value)) /* end */',
          )
        },
      }
    },
  }),
  valid: [
    'fn(/* note */ ((value)) /* end */\n/* next */)',
    'fn(\n// #region\n/* note */ ((value)) /* end */ // oxlint-disable-line demo/check\n)',
  ],
  invalid: [],
})

run({
  name: 'decorated class range',
  rule: defineTypedRule({
    create({ sourceCode }) {
      return {
        ClassDeclaration(node) {
          const range = getNodeRangeWithComments(sourceCode, node)

          assert.equal(
            sourceCode.text.slice(...range),
            '// note\n@sealed\nclass Box {}',
          )
        },
      }
    },
  }),
  config: { languageOptions: { parserOptions: { lang: 'ts' } } },
  valid: ['// note\n@sealed\nclass Box {}'],
  invalid: [],
})

run({
  name: 'trailing comments stop at the original end line',
  rule: defineTypedRule({
    create({ sourceCode }) {
      return {
        Identifier(node) {
          const range = getNodeRangeWithComments(sourceCode, node, {
            includeTrailingComments: true,
          })

          assert.equal(
            sourceCode.text.slice(...range),
            'value /* first\nend */',
          )
        },
      }
    },
  }),
  valid: ['value /* first\nend */ /* next */'],
  invalid: [],
})

run({
  name: 'expand only through safe pairs of grouping parentheses',
  rule: defineTypedRule({
    create({ sourceCode, settings }) {
      return {
        Identifier(node) {
          if (node.name !== 'value') {
            return
          }

          const range = getNodeRangeWithComments(sourceCode, node, {
            includeParentheses: true,
            includeTrailingComments: true,
            isBoundary: comment => comment.value.includes('#region'),
          })

          assert.equal(
            sourceCode.text.slice(...range),
            settings['expected'] ?? 'value',
          )
        },
      }
    },
  }),
  valid: [
    '(/* #region */ value)',
    '(value /* #region */)',
    '(/* oxlint-disable-next-line demo/check */\nvalue)',
    '(value /* eslint-disable-line demo/check */)',
    '(// @ts-ignore\nvalue)',
    { code: '(/* #region */ ((value)))', settings: { expected: '((value))' } },
    {
      code: '((value) /* end */ /* #region */)',
      settings: { expected: '(value) /* end */' },
    },
    {
      code: 'fn((/* note */ (value)))',
      settings: { expected: '(/* note */ (value))' },
    },
  ],
  invalid: [],
})

run({
  name: 'ordinary comments with directive-like prefixes',
  rule: defineTypedRule({
    create({ sourceCode }) {
      return {
        ExpressionStatement(node) {
          assert.equal(
            sourceCode.text.slice(
              ...getNodeRangeWithComments(sourceCode, node),
            ),
            sourceCode.text,
          )
        },
      }
    },
  }),
  valid: [
    '// global settings for the panel\nvalue',
    '// eslint migration notes\nvalue',
    '// oxlint compatibility\nvalue',
    '/* eslint migration notes */\nvalue',
    '/* oxlint compatibility */\nvalue',
    '// exported helpers\nvalue',
  ],
  invalid: [],
})

run({
  name: 'check each custom boundary once per range query',
  rule: defineTypedRule({
    create({ sourceCode }) {
      return {
        Identifier(node) {
          for (let pass = 0; pass < 2; pass++) {
            const visited = new Set<number>()
            const marker = /#region/gu
            const range = getNodeRangeWithComments(sourceCode, node, {
              includeParentheses: true,
              includeTrailingComments: true,
              isBoundary(comment) {
                assert.ok(!visited.has(comment.range[0]))
                visited.add(comment.range[0])

                return marker.test(comment.value)
              },
            })

            assert.equal(sourceCode.text.slice(...range), '/* note */ value')
            assert.equal(visited.size, 2)
          }
        },
      }
    },
  }),
  valid: [
    '(/* #region */ /* note */ value)',
    '(/* note */ value /* #region */)',
  ],
  invalid: [],
})
