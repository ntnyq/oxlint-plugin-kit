import { defineConfig } from 'tsdown'

export default defineConfig({
  dts: true,
  entry: {
    index: 'src/index.ts',
    'vitest-tester': 'src/tester/vitest.ts',
    vue: 'src/vue/index.ts',
  },
})
