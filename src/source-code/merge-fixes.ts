import type { Fix, SourceCode } from '@oxlint/plugins'

/**
 * Checks whether an edit boundary would split a UTF-16 surrogate pair.
 *
 * @param text - Original source text.
 * @param offset - Boundary between code units.
 * @returns Whether the preceding code unit starts a supplementary code point.
 */
function splitsSurrogatePair(text: string, offset: number): boolean {
  // Supplementary code points exceed the largest single UTF-16 code unit.
  return (text.codePointAt(offset - 1) ?? 0) > 0xffff
}

/**
 * Combines edits into a single replacement, preserving untouched text between edits.
 *
 * @param sourceCode - The original file text.
 * @param fixes - Original UTF-16 offsets must preserve surrogate pairs. Tied insertions keep input order.
 * @returns One fix, or `undefined` for empty input, invalid ranges or overlapping edits.
 *
 * @example
 * ```typescript
 * import { mergeFixes } from 'oxlint-plugin-kit'
 *
 * mergeFixes({ text: 'a + b' }, [
 *   { range: [4, 5], text: 'a' },
 *   { range: [0, 1], text: 'b' },
 * ]) // { range: [0, 5], text: 'b + a' }
 * ```
 */
export function mergeFixes(
  sourceCode: Pick<SourceCode, 'text'>,
  fixes: readonly Fix[],
): Fix | undefined {
  // Insertions at a replacement's start must come before that replacement.
  const sorted =
    fixes.length < 2
      ? fixes
      : fixes.toSorted(
          (a, b) => a.range[0] - b.range[0] || a.range[1] - b.range[1],
        )
  const first = sorted[0]

  if (!first) {
    return undefined
  }

  const source = sourceCode.text
  const start = first.range[0]
  let cursor = start
  let text = ''

  for (const {
    range: [from, to],
    text: replacement,
  } of sorted) {
    if (
      !Number.isInteger(from)
      || !Number.isInteger(to)
      || from < 0
      || from < cursor
      || to < from
      || to > source.length
      || splitsSurrogatePair(source, from)
      || splitsSurrogatePair(source, to)
    ) {
      return undefined
    }

    text += source.slice(cursor, from) + replacement
    cursor = to
  }

  return {
    range: [start, cursor],
    text,
  }
}
