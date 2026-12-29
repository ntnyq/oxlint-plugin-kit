import {
  MAX_EVALUATION_DEPTH,
  MAX_SCOPED_STEPS,
} from '../../analysis/evaluate/limits'
import type { Shape } from './shape'

/**
 * Evaluate a finite assignability test, retaining uncertainty for unsupported shapes.
 * @param input - Checked type in the conditional.
 * @param target - Type following `extends`.
 * @param depth - Current recursion depth in the type traversal.
 * @returns The assignability result, or `undefined` for unsupported comparisons or exhausted limits.
 */
export function isTypeAssignable(
  input: Shape,
  target: Shape,
  depth: number,
): boolean | undefined {
  let remaining = MAX_SCOPED_STEPS

  function compare(
    left: Shape,
    right: Shape,
    level: number,
  ): boolean | undefined {
    if (level > MAX_EVALUATION_DEPTH || remaining-- <= 0) {
      return undefined
    }

    if (
      right.primitive === 'unknown'
      || right.primitive === 'any'
      || left.primitive === 'never'
    ) {
      return true
    }

    if (left.alternatives) {
      const results = new Set(
        left.alternatives.map(part => compare(part, right, level + 1)),
      )

      return results.has(false)
        ? false
        : results.has(undefined)
          ? undefined
          : true
    }

    if (right.alternatives) {
      const results = new Set(
        right.alternatives.map(part => compare(left, part, level + 1)),
      )

      return results.has(true)
        ? true
        : results.has(undefined)
          ? undefined
          : false
    }

    if (left.primitive === 'any' || left.incomplete || right.incomplete) {
      return undefined
    }

    const kind =
      left.primitive
      ?? (left.entries || left.element
        ? 'object'
        : left.booleanValue !== undefined
          ? 'boolean'
          : undefined)

    if (right.primitive) {
      if (left.keys) {
        return left.keys.every(
          key => right.primitive === (key.numeric ? 'number' : 'string'),
        )
      }

      return kind ? kind === right.primitive : undefined
    }

    if (right.booleanValue !== undefined) {
      return kind || left.keys
        ? left.booleanValue === right.booleanValue
        : undefined
    }

    if (right.keys) {
      return left.keys
        ? left.keys.every(key =>
            right.keys?.some(
              other =>
                other.name === key.name && !!other.numeric === !!key.numeric,
            ),
          )
        : kind
          ? false
          : undefined
    }

    if (left.element && right.element) {
      return compare(
        left.element(undefined, level + 1),
        right.element(undefined, level + 1),
        level + 1,
      )
    }

    if (!left.entries || !right.entries) {
      return undefined
    }

    let uncertain = false

    for (const targetField of right.entries) {
      const { field } = targetField

      if (!('optional' in field) || field.name === undefined) {
        return undefined
      }

      const entry = left.entries.find(item => item.field.name === field.name)

      if (!entry || !('optional' in entry.field)) {
        if (!field.optional) {
          return false
        }

        continue
      }

      if (!field.optional && entry.field.optional) {
        return false
      }

      const result =
        entry.read
        && targetField.read
        && compare(
          entry.read(level + 1),
          targetField.read(level + 1),
          level + 1,
        )

      if (result === false) {
        return false
      }

      uncertain ||= result === undefined
    }

    return uncertain ? undefined : true
  }

  return compare(input, target, depth)
}
