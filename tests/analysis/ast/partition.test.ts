import assert from 'node:assert/strict'
import { expectTypeOf } from 'vitest'
import { defineTypedRule, getLinesBetween, partitionNodes } from '../../../src'
import { run } from '../../../src/tester/vitest'

run({
  name: 'partition statements by blank lines',
  rule: defineTypedRule({
    create({ sourceCode, settings }) {
      return {
        Program({ body }) {
          const nodes = Object.freeze([...body])
          const indices: number[] = []
          const groups = partitionNodes(nodes, (previous, current, index) => {
            assert.equal(previous, body[index - 1])
            assert.equal(current, body[index])
            indices.push(index)

            return getLinesBetween(previous, current, sourceCode) > 0
          })

          expectTypeOf(groups).toEqualTypeOf<(typeof body)[]>()
          assert.deepEqual(
            indices,
            body.slice(1).map((_, index) => index + 1),
          )
          assert.deepEqual(
            groups.map(group => group.length),
            settings['sizes'],
          )
          assert.deepEqual(groups.flat(), body)
        },
      }
    },
  }),
  valid: [
    { code: '// empty', settings: { sizes: [] } },
    { code: 'a()', settings: { sizes: [1] } },
    { code: 'a(); b();\n// note\nc()', settings: { sizes: [3] } },
    {
      code: 'a();\n\nb();\n\nc(); d();\n\ne()',
      settings: { sizes: [1, 1, 2, 1] },
    },
    {
      code: 'type A = string\n\ntype B = A',
      filename: 'types.ts',
      settings: { sizes: [1, 1] },
    },
  ],
  invalid: [],
})
