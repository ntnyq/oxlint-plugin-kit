import type { Fix, Fixer } from '@oxlint/plugins'

/**
 * Shares one lazily computed replacement across diagnostics for the same edit.
 * Create a new callback for each group in each file. Oxlint can leave a
 * diagnostic after applying overlapping fixes on the first `--fix` pass.
 * For a single pass, report the group once or give each report its own
 * non-overlapping edit.
 *
 * @template Result - The replacement or no-fix result returned by the factory.
 * @param createFix - Computes a single fix using the first caller's fixer.
 * @returns A callback that caches even null or undefined. A thrown error
 *   propagates and leaves the next call free to retry.
 *
 * @example
 * ```typescript
 * import { createSharedFix } from 'oxlint-plugin-kit'
 *
 * // For the literal "ok", report both quotes with the same replacement.
 * const fix = createSharedFix(fixer => fixer.replaceText(node, "'ok'"))
 * for (const loc of quoteLocations) {
 *   context.report({ loc, message: 'Use single quotes.', fix })
 * }
 * ```
 */
export function createSharedFix<Result extends Fix | null | undefined>(
  createFix: (fixer: Fixer) => Result,
): (fixer: Fixer) => Result {
  let result: Result
  let computed = false

  return fixer => {
    if (!computed) {
      result = createFix(fixer)
      computed = true
    }

    return result
  }
}
