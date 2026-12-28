import assert from 'node:assert/strict'
import type { ESTree } from '@oxlint/plugins'
import { expectTypeOf, it } from 'vitest'
import {
  defineTypedRule,
  findReference,
  getImportBinding,
  getImportReferences,
} from '../../../src'
import { getVariableImportBinding } from '../../../src/analysis/imports/bindings'
import type { ImportBinding } from '../../../src/analysis/imports/bindings'
import { run } from '../../../src/tester/vitest'

it('describes named and namespace import bindings', () => {
  expectTypeOf<ImportBinding>().toEqualTypeOf<{
    source: string
    importedName: string | null
    localName: string
    typeOnly: boolean
    specifier: ESTree.ImportDeclarationSpecifier
  }>()
})

run({
  name: 'import-bindings',
  rule: defineTypedRule({
    create({ sourceCode }) {
      const imports = new Map<string, (string | boolean | null)[]>()
      const references = new Map<string, number>()
      const localCalls: ([string, string | null, string] | undefined)[] = []

      return {
        Identifier(node) {
          const binding = getImportBinding(sourceCode, node)

          if (binding) {
            imports.set(node.name, [
              binding.source,
              binding.importedName,
              binding.typeOnly,
            ])
          }
        },
        CallExpression({ callee }) {
          if (callee.type === 'Identifier' && callee.name === 'local') {
            const variable = findReference(sourceCode, callee)?.resolved
            const binding = getVariableImportBinding(variable)

            assert.deepEqual(getImportBinding(sourceCode, callee), binding)
            localCalls.push(
              binding && [
                binding.source,
                binding.importedName,
                binding.localName,
              ],
            )
          }
        },
        ImportDeclaration(node) {
          for (const specifier of node.specifiers) {
            references.set(
              specifier.local.name,
              getImportReferences(sourceCode, specifier).length,
            )
          }
        },
        'Program:exit'() {
          assert.deepEqual(Object.fromEntries(imports), {
            make: ['builder', 'default', false],
            local: ['builder', 'prepare', false],
            Inline: ['builder', 'Part', true],
            Schema: ['schema', 'default', true],
            helpers: ['helpers', null, false],
            quoted: ['names', 'quoted-name', false],
          })
          assert.deepEqual(Object.fromEntries(references), {
            make: 1,
            local: 2,
            Inline: 1,
            Schema: 1,
            helpers: 1,
            quoted: 1,
            unused: 0,
            Merged: 0,
          })
          assert.deepEqual(localCalls, [
            ['builder', 'prepare', 'local'],
            undefined,
            ['builder', 'prepare', 'local'],
          ])
        },
      }
    },
  }),
  config: { languageOptions: { parserOptions: { lang: 'ts' } } },
  valid: [
    `
      import make, { prepare as local, unused, type Part as Inline } from 'builder'
      import type Schema from 'schema'
      import * as helpers from 'helpers'
      import { 'quoted-name' as quoted } from 'names'
      import type { Merged } from 'mixed'

      make(local(), helpers.run(), quoted())
      const Merged = 1
      type Value = [Inline, Schema, Merged]
      void Merged
      function use(local: () => unknown) { local() }
      function outer() { return local() }
      Missing()
    `,
  ],
  invalid: [],
})

run({
  name: 'rejects import definitions pointing to a local identifier',
  rule: defineTypedRule({
    create({ sourceCode }) {
      return {
        ImportSpecifier(node) {
          const [variable] = sourceCode.getDeclaredVariables(node)

          assert.ok(variable)
          const [definition] = variable.defs

          assert.ok(definition)
          assert.equal(
            getVariableImportBinding({
              ...variable,
              defs: [{ ...definition, node: node.local }],
            }),
            undefined,
          )
        },
      }
    },
  }),
  valid: ["import { value } from 'pkg'"],
  invalid: [],
})
