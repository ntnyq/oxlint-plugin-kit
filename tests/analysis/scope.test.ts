import assert from 'node:assert/strict'
import type { Variable } from '@oxlint/plugins'
import type { NodeOfType } from '../../src'
import { defineTypedRule, findReference, findVariable } from '../../src'
import { getEarlierConstDefinition } from '../../src/analysis/scope'
import { run } from '../../src/tester/vitest'

run({
  name: 'const write checks',
  rule: defineTypedRule({
    create({ sourceCode, settings }) {
      const uses: NodeOfType<'Identifier'>[] = []

      return {
        ExpressionStatement({ expression }) {
          if (expression.type === 'Identifier') {
            uses.push(expression)
          }
        },
        'Program:exit'() {
          const first = uses[0]

          assert(first)
          const binding = findReference(sourceCode, first)?.resolved

          assert(binding)

          let scans = 0
          const variable: Variable = {
            ...binding,
            get references() {
              scans++

              return binding.references
            },
          }

          // Check the early reference last, after caching the write check.
          for (const use of uses.toReversed()) {
            const definition = getEarlierConstDefinition(variable, use)

            assert.equal(!!definition, use !== first && !settings['written'])
          }

          assert.equal(scans, 1)
        },
      }
    },
  }),
  valid: [
    'key; const key = 1; key; key;',
    {
      code: 'key; const key = 1; key; key; key = 2;',
      settings: { written: true },
    },
  ],
  invalid: [],
})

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
