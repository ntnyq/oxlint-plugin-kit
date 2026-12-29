import { describe, it } from '@rstest/core'
import { createTester } from './create-tester'

export type { RunOptions, TestCases } from './types'

/**
 * Registers Oxlint rule cases with Rstest. Use `run` for an options
 * object or `runClassic` for separate name, rule and case arguments.
 *
 * @example
 * ```typescript
 * import { run, runClassic } from 'oxlint-plugin-kit/rstest-tester'
 * import { noDebugger } from './no-debugger'
 *
 * run({ name: 'allowed', rule: noDebugger, valid: ['start()'], invalid: [] })
 * runClassic('reported', noDebugger, {
 *   valid: [],
 *   invalid: [{ code: 'debugger;', errors: 1 }],
 * })
 * ```
 */
export const { run, runClassic } = createTester(describe, it)
