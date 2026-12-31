import { expect, it } from 'vitest'
import { defineTypedRule, mergeFixes } from '../../src'
import { run } from '../../src/tester/vitest'

it('preserves gaps, adjacent edits and insertion order without sorting the input', () => {
  const last = { range: [4, 5] as [number, number], text: '' }
  const result = mergeFixes(
    { text: 'a + b!' },
    Object.freeze([
      last,
      { range: [0, 1], text: 'value' },
      { range: [0, 0], text: 'fn' },
      { range: [0, 0], text: '(' },
      { range: [1, 1], text: ')' },
      { range: [5, 6], text: 'c' },
    ]),
  )

  expect(result).toEqual({ range: [0, 6], text: 'fn(value) + c' })
})

it('rejects empty input, overlapping edits and invalid offsets', () => {
  const source = { text: 'abc' }

  expect(mergeFixes(source, [])).toBeUndefined()

  for (const range of [
    [-1, 0],
    [0, 4],
    [2, 1],
    [0.5, 1],
    [1, 1],
    [1, 3],
  ] as [number, number][]) {
    expect(
      mergeFixes(source, [
        { range: [0, 2], text: '' },
        { range, text: 'x' },
      ]),
    ).toBeUndefined()
  }
})

run({
  name: 'merge paired replacements',
  rule: defineTypedRule({
    meta: { fixable: 'code', messages: { rename: 'Rename both markers.' } },
    create({ sourceCode, report }) {
      return {
        ArrayExpression(node) {
          const [first, last] = node.elements

          if (
            first?.type !== 'Identifier'
            || first.name !== 'begin'
            || last?.type !== 'Identifier'
            || last.name !== 'end'
          ) {
            return
          }

          report({
            node,
            messageId: 'rename',
            fix(fixer) {
              return mergeFixes(sourceCode, [
                fixer.replaceText(last, 'stop'),
                fixer.replaceText(first, 'start'),
              ])
            },
          })
        },
      }
    },
  }),
  valid: ['[start, /* gap */ stop]'],
  invalid: [
    {
      code: '[begin, /* gap */ end]',
      errors: [{ messageId: 'rename' }],
      output: '[start, /* gap */ stop]',
    },
  ],
})

it('keeps UTF-16 surrogate pairs intact at edit boundaries', () => {
  const source = { text: 'a😀b' }

  for (const range of [
    [1, 2],
    [2, 2],
    [2, 3],
  ] as [number, number][]) {
    expect(mergeFixes(source, [{ range, text: 'x' }])).toBeUndefined()
  }

  expect(
    mergeFixes(source, [
      { range: [1, 1], text: '(' },
      { range: [3, 3], text: ')' },
    ]),
  ).toEqual({ range: [1, 3], text: '(😀)' })
})
