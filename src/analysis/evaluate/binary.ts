import type { ESTree } from '@oxlint/plugins'
import type { StaticValue } from './types'

/**
 * Evaluates BigInt arithmetic and bitwise operators, excluding shifts and
 * exponentiation because they can grow results disproportionately to the input.
 *
 * @param operator - The operator to apply.
 * @param left - The left BigInt operand.
 * @param right - The right BigInt operand.
 * @returns A wrapper containing the evaluated BigInt, or `undefined` for an
 *   unsupported operator or a zero divisor in division or remainder.
 */
function getBigIntBinaryValue(
  operator: ESTree.BinaryOperator,
  left: bigint,
  right: bigint,
): StaticValue | undefined {
  switch (operator) {
    case '+':
      return {
        value: left + right,
      }
    case '-':
      return {
        value: left - right,
      }
    case '*':
      return {
        value: left * right,
      }
    case '/':
      return right === 0n ? undefined : { value: left / right }
    case '%':
      return right === 0n ? undefined : { value: left % right }
    case '&':
      return {
        value: left & right,
      }
    case '|':
      return {
        value: left | right,
      }
    case '^':
      return {
        value: left ^ right,
      }
    default:
      return undefined
  }
}

/**
 * Evaluates binary operators on known primitives using JavaScript coercion.
 *
 * @param operator - The operator to apply.
 * @param left - The evaluated left operand.
 * @param right - The evaluated right operand.
 * @returns A wrapper containing the result. Returns `undefined` for unsupported
 *   operations, including mixed Number and BigInt arithmetic, and for BigInt
 *   division or remainder by zero.
 *
 * @example
 * ```typescript
 * import { getBinaryValue } from './binary'
 *
 * getBinaryValue('+', 'item-', 2) // { value: 'item-2' }
 * ```
 */
export function getBinaryValue(
  operator: ESTree.BinaryOperator,
  left: StaticValue['value'],
  right: StaticValue['value'],
): StaticValue | undefined {
  switch (operator) {
    case '==':
      return {
        value: left == right,
      }
    case '!=':
      return {
        value: left != right,
      }
    case '===':
      return {
        value: left === right,
      }
    case '!==':
      return {
        value: left !== right,
      }
  }

  if (
    operator === '+' &&
    (typeof left === 'string' || typeof right === 'string')
  ) {
    return {
      value: String(left) + String(right),
    }
  }

  // Keep strings and BigInts intact for the relational operators' native coercion.
  const leftOperand =
    typeof left === 'string' || typeof left === 'bigint' ? left : Number(left)
  const rightOperand =
    typeof right === 'string' || typeof right === 'bigint'
      ? right
      : Number(right)

  switch (operator) {
    case '<':
      return {
        value: leftOperand < rightOperand,
      }
    case '<=':
      return {
        value: leftOperand <= rightOperand,
      }
    case '>':
      return {
        value: leftOperand > rightOperand,
      }
    case '>=':
      return {
        value: leftOperand >= rightOperand,
      }
  }

  if (typeof left === 'bigint' || typeof right === 'bigint') {
    return typeof left === 'bigint' && typeof right === 'bigint'
      ? getBigIntBinaryValue(operator, left, right)
      : undefined
  }

  const leftNumber = Number(leftOperand)
  const rightNumber = Number(rightOperand)

  switch (operator) {
    case '+':
      return {
        value: leftNumber + rightNumber,
      }
    case '-':
      return {
        value: leftNumber - rightNumber,
      }
    case '*':
      return {
        value: leftNumber * rightNumber,
      }
    case '/':
      return {
        value: leftNumber / rightNumber,
      }
    case '%':
      return {
        value: leftNumber % rightNumber,
      }
    case '**':
      return {
        value: leftNumber ** rightNumber,
      }
    case '<<':
      return {
        value: leftNumber << rightNumber,
      }
    case '>>':
      return {
        value: leftNumber >> rightNumber,
      }
    case '>>>':
      return {
        value: leftNumber >>> rightNumber,
      }
    case '&':
      return {
        value: leftNumber & rightNumber,
      }
    case '|':
      return {
        value: leftNumber | rightNumber,
      }
    case '^':
      return {
        value: leftNumber ^ rightNumber,
      }
    default:
      return undefined
  }
}
