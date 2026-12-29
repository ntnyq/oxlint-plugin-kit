import { RuleTester } from 'oxlint/plugins-dev'
import type { Rule, RunOptions, TestCases } from './types'

/**
 * Connects RuleTester to a test framework without changing its hooks on import.
 *
 * @param describe - Framework hook for collecting suites, which may defer its callback.
 * @param it - Framework hook for individual cases and any supported focused cases.
 * @returns The `run` and `runClassic` functions bound to these framework hooks.
 */
export function createTester(
  describe: RuleTester.DescribeFn,
  it: RuleTester.ItFn,
) {
  /**
   * Registers a rule's test cases with the test framework using a single options object.
   *
   * @template Definition - The rule used to infer the options and message IDs.
   * @param options - The rule, its cases, and optional tester configuration.
   * @param options.name - The rule name to use for the suite.
   * @param options.rule - The Oxlint rule implementation to test.
   * @param [options.options] - Rule options used when a case omits its own.
   * @param [options.config] - Extra configuration merged into RuleTester's
   *   shared configuration. Omission or `null` uses the shared configuration alone.
   * @param options.valid - Cases expected to produce no diagnostics.
   * @param options.invalid - Cases with expected diagnostics and optional fixes.
   * @returns No value. The cases are registered with the test framework.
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
  function run<Definition extends Rule>({
    name,
    rule,
    config,
    ...tests
  }: RunOptions<Definition>) {
    runClassic(name, rule, tests, config)
  }

  /**
   * Registers Oxlint RuleTester cases with the test framework.
   *
   * @template Definition - The rule used to infer the options and message IDs.
   * @param name - The rule name to use for the suite.
   * @param rule - The Oxlint rule implementation to test.
   * @param tests - The valid and invalid cases and optional shared rule options.
   * @param [config] - Extra configuration merged into RuleTester's shared
   *   configuration. Omission or `null` uses the shared configuration alone.
   * @returns No value. The cases are registered with the test framework.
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
  function runClassic<Definition extends Rule>(
    name: string,
    rule: Definition,
    { options, ...tests }: TestCases<NoInfer<Definition>>,
    config?: RuleTester.Config | null,
  ) {
    if (options !== undefined) {
      tests.valid = tests.valid.map(test => {
        if (typeof test === 'string') {
          return {
            code: test,
            options,
          }
        }

        return test.options === undefined ? { ...test, options } : test
      })
      tests.invalid = tests.invalid.map(test =>
        test.options === undefined ? { ...test, options } : test,
      )
    }

    withHooks(() => new RuleTester(config).run(name, rule, tests))
  }

  /**
   * Installs framework hooks for one synchronous step of RuleTester registration.
   * Some frameworks defer suite callbacks, so each callback reinstalls the hooks.
   *
   * @param register - The callback to run before restoring the previous hooks.
   */
  function withHooks(register: () => void) {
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
        describe(name, () => withHooks(collect))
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

  return {
    run,
    runClassic,
  }
}
