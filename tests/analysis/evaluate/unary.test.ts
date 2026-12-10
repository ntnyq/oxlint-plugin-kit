import type { ESTree } from '@oxlint/plugins'
import { expect, it } from 'vitest'
import type { StaticValue } from '../../../src/analysis/evaluate/types'
import { getUnaryValue } from '../../../src/analysis/evaluate/unary'

type UnaryCase = [
  operator: ESTree.UnaryOperator,
  operand: StaticValue['value'],
  expected: StaticValue | undefined,
]

it.each<UnaryCase>([
  ['!', 0, { value: true }],
  ['!', 0n, { value: true }],
  ['!', NaN, { value: true }],
  ['!', '0', { value: false }],
  ['typeof', null, { value: 'object' }],
  ['typeof', undefined, { value: 'undefined' }],
  ['typeof', NaN, { value: 'number' }],
  ['typeof', 0n, { value: 'bigint' }],
  ['void', 0, { value: undefined }],
  ['+', '3', { value: 3 }],
  ['+', '-0', { value: -0 }],
  ['+', 'text', { value: NaN }],
  ['+', null, { value: 0 }],
  ['+', undefined, { value: NaN }],
  ['+', 1n, undefined],
  ['-', '3', { value: -3 }],
  ['-', 0, { value: -0 }],
  ['-', -0, { value: 0 }],
  ['-', 2n, { value: -2n }],
  ['~', 2, { value: -3 }],
  ['~', Infinity, { value: -1 }],
  ['~', 4_294_967_297.75, { value: -2 }],
  ['~', 2n, { value: -3n }],
  ['~', 4_294_967_296n, { value: -4_294_967_297n }],
  ['delete', 0, undefined],
])('evaluates %s with %o', (operator, operand, expected) => {
  expect(getUnaryValue(operator, operand)).toStrictEqual(expected)
})
