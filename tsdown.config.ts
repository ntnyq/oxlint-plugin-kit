import { defineConfig } from 'tsdown'

export default defineConfig({
  deps: { neverBundle: ['bun:test'] },
  dts: true,
  entry: {
    'bun-tester': 'src/tester/bun.ts',
    index: 'src/index.ts',
    'jest-tester': 'src/tester/jest.ts',
    'mocha-tester': 'src/tester/mocha.ts',
    'node-tester': 'src/tester/node.ts',
    'rstest-tester': 'src/tester/rstest.ts',
    'vitest-tester': 'src/tester/vitest.ts',
    vue: 'src/vue/index.ts',
  },
})
