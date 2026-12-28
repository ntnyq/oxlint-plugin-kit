import { describe, it } from '@jest/globals'
import { createTester } from './create-tester'

export type { RunOptions, TestCases } from './types'

export const { run, runClassic } = createTester(describe, it)
