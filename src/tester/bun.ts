import { describe, it } from 'bun:test'
import { createTester } from './create-tester'

export type { RunOptions, TestCases } from './types'

/**
 * Registers a Bun test without reading `it.only` during suite setup.
 *
 * @param name - Case name assigned by RuleTester.
 * @param test - Callback that runs the case and checks its diagnostics.
 */
function register(name: string, test: () => void) {
  it(name, test)
}

/**
 * Defers access to `it.only` until a focused case is requested because Bun
 * throws when the property is read in CI.
 *
 * @param name - Focused case name.
 * @param test - Callback for the selected case.
 */
register.only = (name: string, test: () => void) => it.only(name, test)

/**
 * Registers Oxlint rule cases with Bun. Use `run` for an options
 * object or `runClassic` for separate name, rule and case arguments.
 *
 * @example
 * ```typescript
 * import { run, runClassic } from 'oxlint-plugin-kit/bun-tester'
 * import { noDebugger } from './no-debugger'
 *
 * run({ name: 'allowed', rule: noDebugger, valid: ['start()'], invalid: [] })
 * runClassic('reported', noDebugger, {
 *   valid: [],
 *   invalid: [{ code: 'debugger;', errors: 1 }],
 * })
 * ```
 */
export const { run, runClassic } = createTester(describe, register)
