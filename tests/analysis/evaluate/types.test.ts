import type { ESTree } from '@oxlint/plugins'
import { expectTypeOf, it } from 'vitest'
import type { NodeOfType } from '../../../src/analysis/ast/types'
import type {
  ScopedEvaluation,
  StaticValue,
} from '../../../src/analysis/evaluate/types'

it('represents a known primitive, including undefined', () => {
  expectTypeOf<StaticValue>().toEqualTypeOf<{
    value: string | number | bigint | boolean | null | undefined
  }>()
})

it('resolves identifiers and permits unknown values', () => {
  expectTypeOf<ScopedEvaluation['remaining']>().toEqualTypeOf<number>()
  expectTypeOf<ScopedEvaluation['resolveIdentifier']>().toEqualTypeOf<
    (
      identifier: NodeOfType<'Identifier'>,
      evaluateInitializer: (node: ESTree.Expression) => StaticValue | undefined,
    ) => StaticValue | undefined
  >()
})
