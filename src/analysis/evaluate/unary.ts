import type { ESTree } from '@oxlint/plugins'
import type { StaticValue } from './types'

/**
 * Evaluates a unary operator on a known primitive.
 *
 * @param operator - The unary operator to apply.
 * @param value - The evaluated operand.
 * @returns The wrapped result, including `{ value: undefined }` for `void`.
 *   Unsupported operations such as unary plus on a BigInt return `undefined`.
 *
 * @example
 * ```typescript
 * import { getUnaryValue } from './unary'
 *
 * getUnaryValue('typeof', null) // { value: 'object' }
 * ```
 */
export function getUnaryValue(
  operator: ESTree.UnaryOperator,
  value: StaticValue['value'],
): StaticValue | undefined {
  switch (operator) {
    case '!':
      return {
        value: !value,
      }
    case 'typeof':
      return {
        value: value === null ? 'object' : typeof value,
      }
    case 'void':
      return {
        value: undefined,
      }
    case '+':
      return typeof value === 'bigint' ? undefined : { value: Number(value) }
    case '-':
      return {
        value: typeof value === 'bigint' ? -value : -Number(value),
      }
    case '~':
      return {
        value: typeof value === 'bigint' ? ~value : ~Number(value),
      }
    default:
      return undefined
  }
}
