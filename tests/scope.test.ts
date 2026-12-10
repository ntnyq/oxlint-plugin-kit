import assert from 'node:assert/strict'
import type { ESTree } from '@oxlint/plugins'
import { expectTypeOf } from 'vitest'
import type { ImportedCalleePath, ImportedExpressionPath } from '../src'
import {
  defineTypedRule,
  findReference,
  findVariable,
  getImportBinding,
  getImportedCallee,
  getImportedCalleePath,
  getImportedExpressionPath,
  getImportReferences,
} from '../src'
import { run } from '../src/vitest-tester'

run({
  name: 'import-bindings',
  rule: defineTypedRule({
    create({ sourceCode }) {
      const imports = new Map<string, (string | boolean | null)[]>()
      const references = new Map<string, number>()
      const localUses: string[] = []

      return {
        Identifier(node) {
          const reference = findReference(sourceCode, node)
          if (!reference) {
            return
          }

          const { name } = node
          const binding = getImportBinding(sourceCode, node)
          if (binding) {
            imports.set(name, [
              binding.source,
              binding.importedName,
              binding.typeOnly,
            ])
            return
          }

          if (name === 'local' || name === 'Missing') {
            const variable = findVariable(sourceCode.getScope(node), name)
            assert.equal(variable, reference.resolved ?? undefined)
            localUses.push(name)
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
          assert.deepEqual(localUses, ['local', 'Missing'])
          assert.equal(findVariable(null, 'anything'), undefined)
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
  name: 'imported-callee-paths',
  rule: defineTypedRule({
    createOnce(context) {
      const targets: (ImportedCalleePath | null)[] = []
      function collectTarget(
        node: ESTree.CallExpression | ESTree.NewExpression,
      ) {
        const target = getImportedCalleePath(context.sourceCode, node)
        expectTypeOf(target).toEqualTypeOf<ImportedCalleePath | undefined>()
        targets.push(target ?? null)
      }

      return {
        before() {
          targets.length = 0
        },
        CallExpression: collectTarget,
        NewExpression: collectTarget,
        'Program:exit'() {
          assert.deepEqual(targets, context.settings['targets'])
        },
      }
    },
  }),
  valid: [
    {
      code: `
        import * as fs from 'node:fs'
        import { promises as io } from 'node:fs'
        import client from 'pkg'
        import { 'quoted-name' as quoted } from 'pkg'
        const alias = fs
        const key = 'read' + 'File', branch = 'promises'
        const { [key]: read } = alias[branch]
        const { promises: { readFile: nested } } = fs
        const readAgain = read
        fs.promises.readFile()
        io?.[key]?.()
        readAgain()
        nested()
        new client.Client()
        quoted()
        fs()
        fs[dynamic]()
        function shadow(readAgain) { readAgain() }
      `,
      settings: {
        targets: [
          ...Array.from({ length: 4 }, () => ({
            source: 'node:fs',
            path: ['promises', 'readFile'],
          })),
          { source: 'pkg', path: ['default', 'Client'] },
          { source: 'pkg', path: ['quoted-name'] },
          null,
          null,
          null,
        ],
      },
    },
    {
      filename: 'aliases.ts',
      code: `
        import { run } from 'pkg'
        import type { Shape } from 'types';
        import source wasm from './module.wasm';
        const wrapped = run as typeof run
        wrapped!()
        let mutable = run
        mutable()
        const reassigned = run
        reassigned = other
        reassigned()
        const { withDefault = run, ...rest } = run
        withDefault()
        rest.method()
        const [element] = run
        element()
        const { [key]: dynamic } = run
        dynamic()
        early()
        const early = run
        const cycleA = cycleB, cycleB = cycleA
        cycleB()
        Shape()
        wasm()
      `,
      settings: {
        targets: [
          { source: 'pkg', path: ['run'] },
          ...Array.from({ length: 10 }, () => null),
        ],
      },
    },
  ],
  invalid: [],
})

run({
  name: 'imported-callees',
  rule: defineTypedRule({
    create({ sourceCode }) {
      const names: (string | undefined)[] = []
      return {
        CallExpression(node) {
          names.push(getImportedCallee(sourceCode, node)?.importedName)
        },
        NewExpression(node) {
          names.push(getImportedCallee(sourceCode, node)?.importedName)
        },
        'Program:exit'() {
          assert.deepEqual(names, [
            'readFile',
            'create',
            'writeFile',
            'rm',
            'default',
            'Client',
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
          ])
        },
      }
    },
  }),
  config: { languageOptions: { parserOptions: { lang: 'ts' } } },
  valid: [
    `
    import make, { readFile as read, Client } from 'target'
    import * as fs from 'fs'
    import type { Shape } from 'types';
    import source wasm from './module.wasm';
    (read as typeof read)()
    fs.create()
    fs['writeFile']()
    fs?.rm()
    make()
    new Client()
    fs[key]()
    fs.promises.readFile()
    make.method()
    Shape()
    function example(fs: any, read: any) { fs.create(); read() }
    wasm()
  `,
  ],
  invalid: [],
})

run({
  name: 'imported-expression-paths',
  rule: defineTypedRule({
    create({ sourceCode }) {
      const paths: (ImportedExpressionPath | null)[] = []
      function collect(expression: ESTree.Expression) {
        paths.push(getImportedExpressionPath(sourceCode, expression) ?? null)
      }
      return {
        VariableDeclarator(node) {
          if (
            node.id.type === 'Identifier' &&
            node.id.name === 'handler' &&
            node.init
          ) {
            collect(node.init)
          }
        },
        CallExpression(node) {
          if (
            node.callee.type === 'Identifier' &&
            node.callee.name === 'register'
          ) {
            for (const arg of node.arguments) {
              if (arg.type !== 'SpreadElement') {
                collect(arg)
              }
            }
          }
        },
        ExportDefaultDeclaration(node) {
          if (node.declaration.type === 'ChainExpression') {
            collect(node.declaration)
          }
        },
        'Program:exit'() {
          assert.deepEqual(paths, [
            { source: 'pkg', path: ['run'] },
            { source: 'pkg', path: ['run'] },
            { source: 'pkg', path: ['run'] },
            { source: 'pkg', path: [] },
            { source: 'pkg', path: ['default'] },
            null,
            null,
            null,
            { source: 'pkg', path: ['run'] },
          ])
        },
      }
    },
  }),
  config: { languageOptions: { parserOptions: { lang: 'ts' } } },
  valid: [
    `
    import * as api from 'pkg'
    import service from 'pkg'
    import type { Shape } from 'types'
    import source wasm from './module.wasm'
    const key = 'run'
    const handler = api[key] as unknown
    register(handler, api.run, api, service, Shape, wasm)
    { const api = { run: () => {} }; register(api.run) }
    export default api?.[key]
  `,
  ],
  invalid: [],
})
