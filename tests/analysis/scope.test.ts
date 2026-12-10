import assert from 'node:assert/strict'
import { defineTypedRule, findReference, findVariable } from '../../src'
import { getEarlierConstDefinition } from '../../src/analysis/scope'
import { run } from '../../src/tester/vitest'

run({
  name: 'scope-references',
  rule: defineTypedRule({
    create({ sourceCode }) {
      const localUses: string[] = []

      return {
        Identifier(node) {
          const reference = findReference(sourceCode, node)

          if (reference) {
            const variable = findVariable(sourceCode.getScope(node), node.name)

            assert.equal(variable, reference.resolved ?? undefined)
            if (node.name === 'local' && !reference.init) {
              assert.equal(variable?.defs[0]?.type, 'Parameter')
            }
            localUses.push(node.name)
          }
        },
        'Program:exit'() {
          assert.deepEqual(localUses, [
            'local',
            'outer',
            'local',
            'outer',
            'Missing',
          ])
          assert.equal(findVariable(null, 'anything'), undefined)
        },
      }
    },
  }),
  config: { languageOptions: { parserOptions: { lang: 'ts' } } },
  valid: [
    `
      const local = 0
      const outer = 1
      function use(local: () => unknown) { { local(); outer; } }
      Missing()
    `,
  ],
  invalid: [],
})

run({
  name: 'earlier const definitions',
  rule: defineTypedRule({
    create({ sourceCode }) {
      const initializers: [string, string | undefined][] = []

      return {
        ExpressionStatement({ expression }) {
          if (expression.type !== 'Identifier') {
            return
          }

          const variable = findReference(sourceCode, expression)?.resolved
          const definition = getEarlierConstDefinition(variable, expression)

          if (definition) {
            assert.equal(definition.name.name, expression.name)
            assert.equal(definition.declarator.init, definition.init)
          }

          initializers.push([
            expression.name,
            definition && sourceCode.getText(definition.init),
          ])
        },
        'Program:exit'() {
          assert.deepEqual(initializers, [
            ['earlier', '1'],
            ['later', undefined],
            ['mutable', undefined],
            ['reassigned', undefined],
            ['bound', '{ value: 6 }'],
          ])
        },
      }
    },
  }),
  valid: [
    `
      const earlier = 1
      earlier;
      later;
      const later = 2
      let mutable = 3
      mutable;
      const reassigned = 4
      reassigned = 5
      reassigned;
      const { value: bound } = { value: 6 }
      bound;
    `,
  ],
  invalid: [],
})
