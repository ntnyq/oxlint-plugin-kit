import type { ESTree } from '@oxlint/plugins'
import type { StaticValue } from './types'

/**
 * Combines cooked template text and evaluated substitutions within the length limit.
 *
 * @param expression - The template literal to assemble.
 * @param evaluateSubstitution - Resolves each interpolated expression.
 * @param [maxLength] - The maximum result length in UTF-16 code units. Omit it for no length cap.
 * @returns A wrapper containing the assembled string, or `undefined` for unknown
 *   substitutions, unavailable cooked text, or a result over the length limit.
 *
 * @example
 * ```typescript
 * import { getStaticValue } from 'oxlint-plugin-kit'
 * import { getTemplateValue } from './template'
 *
 * // Inside a TemplateLiteral visitor for `item-${2}`.
 * getTemplateValue(node, getStaticValue, 6) // { value: 'item-2' }
 * ```
 */
export function getTemplateValue(
  expression: ESTree.TemplateLiteral,
  evaluateSubstitution: (
    substitution: ESTree.Expression,
  ) => StaticValue | undefined,
  maxLength?: number,
): StaticValue | undefined {
  let text = ''

  for (const [index, quasi] of expression.quasis.entries()) {
    if (quasi.value.cooked === null) {
      return undefined
    }

    text += quasi.value.cooked

    const substitution = expression.expressions[index]

    if (substitution) {
      const result = evaluateSubstitution(substitution)

      if (!result) {
        return undefined
      }

      text += String(result.value)
    }

    if (maxLength !== undefined && text.length > maxLength) {
      return undefined
    }
  }

  return {
    value: text,
  }
}
