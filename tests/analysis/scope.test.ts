import assert from 'node:assert/strict'
import type { ESTree, Reference, Variable } from '@oxlint/plugins'
import { expectTypeOf } from 'vitest'
import type { NodeOfType } from '../../src'
import {
  defineTypedRule,
  findReference,
  findVariable,
  getCapturedReferences,
  getReferencesInRange,
} from '../../src'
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

run({
  name: 'captured references',
  rule: defineTypedRule({
    create({ settings, sourceCode }) {
      function check(node: ESTree.Function | ESTree.ArrowFunctionExpression) {
        if (
          node.parent.type !== 'VariableDeclarator'
          && node.parent.type !== 'Program'
        ) {
          return
        }

        const refs = getCapturedReferences(node, sourceCode)

        expectTypeOf(refs).toEqualTypeOf<readonly Reference[]>()
        assert.deepEqual(
          refs.map(ref => ref.identifier.name),
          settings['names'] ?? [],
        )
      }

      return {
        ArrowFunctionExpression: check,
        FunctionExpression: check,
        FunctionDeclaration: check,
        TSDeclareFunction: check,
      }
    },
  }),
  config: { languageOptions: { globals: { console: 'readonly' } } },
  valid: [
    {
      code: 'const a = 1; const f = () => a + a',
      settings: { names: ['a', 'a'] },
    },
    {
      code: 'let a = 0, b = 1; function f(){ a = 2; b++ }',
      settings: { names: ['b'] },
    },
    {
      code: 'const a = 1; const f = () => () => a',
      settings: { names: ['a'] },
    },
    {
      code: 'const a = 1; const f = function inner(){ return inner(a) }',
      settings: { names: ['a'] },
    },
    {
      code: "import {x} from 'pkg'; const f = () => x()",
      settings: { names: ['x'] },
    },
    { code: 'const x = 1; const f = (a: typeof x) => a', filename: 'query.ts' },
    {
      code: "import type {T} from 'pkg'; const f = (a: T) => a",
      filename: 'type.ts',
    },
    {
      code: 'const a = 1; const f = () => typeof a',
      settings: { names: ['a'] },
    },
    'const a = 1; const f = (a) => a',
    'const f = () => console.log(missing)',
    {
      code: 'import { d, key, other, type T } from "pkg"; function outer() { abstract class A { @d abstract [key]: T; @d declare [other]: T } }',
      filename: 'captured-keys.ts',
      settings: { names: ['key', 'd', 'other', 'd'] },
    },
    {
      code: 'import { d, token, type T } from "pkg"; function outer() { abstract class A { @d<T>(token) abstract x: T; @d(token) declare y: T } }',
      filename: 'capture-decorators.ts',
      settings: { names: ['d', 'token', 'd', 'token'] },
    },
    {
      code: 'import Foo from "foo"; const f = () => <Foo/>',
      filename: 'capture.jsx',
      settings: { names: ['Foo'] },
    },
    {
      code: 'import * as UI from "ui"; const f = () => <UI.Button/>',
      filename: 'capture.tsx',
      settings: { names: ['UI'] },
    },
    { filename: 'ambient.ts', code: 'declare function f(): void' },
  ],
  invalid: [],
})

run({
  name: 'references in nested scopes and partial ranges',
  rule: defineTypedRule({
    createOnce(context) {
      return {
        ObjectExpression(node) {
          const { sourceCode } = context
          const [from, to] = node.range

          for (const range of [
            [NaN, to],
            [-1, to],
            [from, Infinity],
            [from, from],
            [to, from],
            [from, to + 0.5],
            [from, sourceCode.text.length + 1],
          ] as const) {
            assert.equal(getReferencesInRange(sourceCode, range).length, 0)
          }

          const references = getReferencesInRange(sourceCode, node)

          expectTypeOf(references).toEqualTypeOf<readonly Reference[]>()
          const names = references.map(ref => ref.identifier.name)

          assert.deepEqual(names, ['first', 'log', 'first', 'last'])
          assert.equal(references[1]?.resolved, null)
          const [start, end] = references[0]!.identifier.range

          assert.deepEqual(
            getReferencesInRange(context.sourceCode, [start + 1, end]),
            [],
          )
          assert.deepEqual(
            getReferencesInRange(context.sourceCode, [start, end - 1]),
            [],
          )
          assert.equal(
            getReferencesInRange(context.sourceCode, [start, end])[0],
            references[0],
          )
        },
        VariableDeclarator(node) {
          const refs = getReferencesInRange(context.sourceCode, node)

          assert.equal(refs[0]?.identifier, node.id)
          assert.ok(refs[0]?.isWrite())
        },
      }
    },
  }),
  config: { languageOptions: { parserOptions: { lang: 'ts' } } },
  valid: [
    'const obj = { first, run: () => log(first), last }; outside()',
    'before(); const other: object = { first, run() { log(first) }, last }',
  ],
  invalid: [],
})

run({
  name: 'references in tokens and full file ranges',
  rule: defineTypedRule({
    create({ sourceCode }) {
      return {
        Program(node) {
          const token = sourceCode.getFirstToken(node)!
          const refs = getReferencesInRange(sourceCode, token)
          const all = getReferencesInRange(sourceCode, [
            0,
            sourceCode.text.length,
          ])

          assert.deepEqual(
            refs.map(ref => ref.identifier.name),
            ['send'],
          )
          assert.deepEqual(
            all.map(ref => ref.identifier.name),
            ['send', 'value'],
          )
          assert.equal(refs[0], all[0])
        },
      }
    },
  }),
  valid: ['  send(value) // end\n  '],
  invalid: [],
})
