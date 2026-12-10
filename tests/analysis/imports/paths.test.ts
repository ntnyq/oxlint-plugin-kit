import assert from 'node:assert/strict'
import type { ESTree } from '@oxlint/plugins'
import { expectTypeOf, it } from 'vitest'
import type {
  ImportedCallee,
  ImportedCalleePath,
  ImportedExpressionPath,
} from '../../../src'
import {
  defineTypedRule,
  getImportedCallee,
  getImportedCalleePath,
  getImportedExpressionPath,
} from '../../../src'
import { run } from '../../../src/tester/vitest'

it('describes a callable import with a concrete export name', () => {
  expectTypeOf<ImportedCallee>().toEqualTypeOf<{
    source: string
    importedName: string
    localName: string
    specifier: ESTree.ImportDeclarationSpecifier
  }>()
})

it('requires a nonempty tuple for an imported callee path', () => {
  expectTypeOf<ImportedCalleePath['path']>().toEqualTypeOf<
    [string, ...string[]]
  >()
})

it('allows an empty expression path for a namespace import', () => {
  expectTypeOf<ImportedExpressionPath>().toEqualTypeOf<
    ImportedCalleePath | { source: string; path: [] }
  >()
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
        import source wasm from '../module.wasm';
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
            'rm',
            'default',
            'Client',
            'run',
            undefined,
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
    import source wasm from '../module.wasm';
    import defer * as deferred from 'later';
    (read as typeof read)()
    fs.create()
    fs['writeFile']()
    fs?.rm();
    (fs?.rm)();
    make()
    new Client()
    deferred.run()
    fs[key]()
    fs.promises.readFile()
    make.method()
    Shape()
    function example(fs: any, read: any) { fs.create(); read() }
    wasm();
    (() => {})()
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
    import source wasm from '../module.wasm'
    const key = 'run'
    const handler = api[key] as unknown
    register(handler, api.run, api, service, Shape, wasm, 42)
    { const api = { run: () => {} }; register(api.run) }
    export default api?.[key]
  `,
  ],
  invalid: [],
})
