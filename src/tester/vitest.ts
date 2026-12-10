import { RuleTester } from 'oxlint/plugins-dev'
import { describe, it } from 'vitest'
import type { Rule, RunOptions, TestCases } from './types'

export type { RunOptions, TestCases } from './types'

/**
 * Registers a rule's test cases with Vitest using a single options object.
 *
 * @template Definition - The rule used to infer the options and message IDs.
 * @param options - The rule, its cases, and optional tester configuration.
 * @param options.name - The rule name to use for the Vitest suite.
 * @param options.rule - The Oxlint rule implementation to test.
 * @param [options.config] - Extra configuration merged into RuleTester's
 *   shared configuration. Omission or `null` uses the shared configuration alone.
 * @param options.valid - Cases expected to produce no diagnostics.
 * @param options.invalid - Cases with expected diagnostics and optional fixes.
 * @returns No value. The cases are registered with Vitest.
 *
 * @example
 * ```typescript
 * import { run } from 'oxlint-plugin-kit/vitest-tester'
 * import { noDebugger } from './no-debugger'
 *
 * run({
 *   name: 'no-debugger',
 *   rule: noDebugger,
 *   config: { languageOptions: { parserOptions: { lang: 'ts' } } },
 *   valid: ['const count: number = 1'],
 *   invalid: [{ code: 'debugger;', errors: [{ messageId: 'unexpectedDebugger' }] }],
 * })
 * ```
 */
export function run<Definition extends Rule>({
  name,
  rule,
  config,
  ...tests
}: RunOptions<Definition>): void {
  runClassic(name, rule, tests, config)
}

/**
 * Registers Oxlint RuleTester cases with Vitest without requiring Vitest globals.
 *
 * @template Definition - The rule used to infer the options and message IDs.
 * @param name - The rule name to use for the Vitest suite.
 * @param rule - The Oxlint rule implementation to test.
 * @param tests - The valid and invalid cases in Oxlint's test case format.
 * @param [config] - Extra configuration merged into RuleTester's shared
 *   configuration. Omission or `null` uses the shared configuration alone.
 * @returns No value. The cases are registered with Vitest.
 *
 * @example
 * ```typescript
 * import { runClassic } from 'oxlint-plugin-kit/vitest-tester'
 * import { noDebugger } from './no-debugger'
 *
 * runClassic('no-debugger', noDebugger, {
 *   valid: ['const count = 1'],
 *   invalid: [{ code: 'debugger;', errors: [{ messageId: 'unexpectedDebugger' }] }],
 * })
 * ```
 */
export function runClassic<Definition extends Rule>(
  name: string,
  rule: Definition,
  tests: TestCases<NoInfer<Definition>>,
  config?: RuleTester.Config | null,
): void {
  withVitestHooks(() => new RuleTester(config).run(name, rule, tests))
}

/**
 * Installs Vitest hooks for one synchronous step of RuleTester registration.
 * Vitest defers suite callbacks, so each callback reinstalls the hooks.
 *
 * @param register - The callback to run before restoring the previous hooks.
 */
function withVitestHooks(register: () => void): void {
  const previousDescribe = RuleTester.describe
  const previousIt = RuleTester.it
  let previousItOnly: RuleTester.ItFn | undefined

  try {
    previousItOnly = RuleTester.itOnly
  } catch {
    // Oxlint throws when no focused test hook is configured.
  }

  try {
    RuleTester.describe = (name, collect) => {
      describe(name, () => withVitestHooks(collect))
    }
    RuleTester.it = it
    register()
  } finally {
    RuleTester.describe = previousDescribe
    RuleTester.it = previousIt

    if (previousItOnly) {
      RuleTester.itOnly = previousItOnly
    }
  }
}
