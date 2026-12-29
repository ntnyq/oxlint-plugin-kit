import { describe, it } from 'bun:test'
import { createTester } from './create-tester'

export type { RunOptions, TestCases } from './types'

// RuleTester reads it.only during registration. Bun throws on that read in CI.
function register(name: string, test: () => void) {
  it(name, test)
}

register.only = (name: string, test: () => void) => it.only(name, test)

export const { run, runClassic } = createTester(describe, register)
