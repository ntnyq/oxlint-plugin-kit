import assert from 'node:assert/strict'
import type { Fix } from '@oxlint/plugins'
import { expectTypeOf, it } from 'vitest'
import { defineTypedRule, removeImportSpecifier } from '../../src'
import type { RemoveImportSpecifierOptions } from '../../src'
import { run } from '../../src/tester/vitest'

it('allows preserveSideEffects to be omitted', () => {
  expectTypeOf<
    Pick<RemoveImportSpecifierOptions, 'preserveSideEffects'>
  >().toEqualTypeOf<{ preserveSideEffects?: boolean }>()
})

run({
  name: 'remove-import-specifier',
  rule: defineTypedRule({
    meta: {
      fixable: 'code',
      messages: { remove: 'Remove the import binding.' },
    },
    create({ report, settings, sourceCode }) {
      return {
        ImportDeclaration(node) {
          const specifier = node.specifiers.find(
            candidate => candidate.local.name === 'target',
          )

          if (specifier) {
            report({
              // Anchor nested diagnostics at the root for RuleTester's lookup.
              node: node.parent.type === 'Program' ? specifier : sourceCode.ast,
              messageId: 'remove',
              fix(fixer) {
                const options = settings['removeSideEffects']
                  ? { preserveSideEffects: false }
                  : undefined
                const binding = settings['detachedSpecifier']
                  ? { ...specifier, parent: node }
                  : specifier
                const fix = removeImportSpecifier(
                  fixer,
                  sourceCode,
                  binding,
                  options,
                )

                expectTypeOf(fix).toEqualTypeOf<Fix[] | undefined>()

                return fix
              },
            })
          }
        },
      }
    },
  }),
  config: { languageOptions: { parserOptions: { lang: 'ts' } } },
  valid: ["import 'pkg'", "import { keep } from 'pkg'"],
  invalid: [
    {
      code: "import {target,keep} from 'pkg'",
      output: "import {keep} from 'pkg'",
      errors: 1,
    },
    {
      code: "import target, * as keep from 'pkg'",
      output: "import  * as keep from 'pkg'",
      errors: 1,
    },
    {
      code: "import keep, * as target from 'pkg'",
      output: "import keep  from 'pkg'",
      errors: 1,
    },
    {
      code: "import keep, { target, } from 'pkg'",
      output: "import keep from 'pkg'",
      errors: 1,
    },
    {
      code: "import keep, { target } from 'pkg'",
      output: "import keep from 'pkg'",
      errors: 1,
    },
    {
      code: "import keep,{target}from'pkg'",
      output: "import keep from'pkg'",
      errors: 1,
    },
    {
      code: "import 保留,{target,}from 'pkg'",
      output: "import 保留 from 'pkg'",
      errors: 1,
    },
    {
      code: "import keep,{target}/* keep */from 'pkg'",
      output: "import keep/* keep */from 'pkg'",
      errors: 1,
    },
    {
      code: "import keep, { /* preserve */ target } from 'pkg'",
      output: null,
      errors: 1,
    },
    {
      code: "import { target /* keep */, other } from 'pkg'",
      output: "import {  /* keep */ other } from 'pkg'",
      errors: 1,
    },
    {
      code: "import { target } from 'pkg'",
      output: "import 'pkg'",
      errors: 1,
    },
    {
      code: "import { target } from 'pkg'",
      output: null,
      settings: { detachedSpecifier: true },
      errors: 1,
    },
    {
      code: "import* as target from'pkg';",
      output: "import 'pkg';",
      errors: 1,
    },
    {
      code: "import target from /* keep */ './data.json' with { type: 'json' }; // keep",
      output: "import /* keep */ './data.json' with { type: 'json' }; // keep",
      errors: 1,
    },
    {
      code: "import target from 'pkg'",
      output: 'export {};',
      settings: { removeSideEffects: true },
      errors: 1,
    },
    {
      code: "import type { target } from 'pkg'",
      output: 'export {};',
      errors: 1,
    },
    {
      code: "run()\nimport type { target } from 'pkg'\n[0].map(run)",
      output: 'run()\nexport {};\n[0].map(run)',
      errors: 1,
    },
    {
      code: "export {}; run()\nimport type { target } from 'pkg'\n[0].map(run)",
      output: 'export {}; run()\n;\n[0].map(run)',
      errors: 1,
    },
    {
      code: "export {}; run()\nimport type { target } from 'pkg'\n`text`",
      output: 'export {}; run()\n;\n`text`',
      errors: 1,
    },
    {
      code: "export {}; run()\nimport type { target } from 'pkg'\n/name/.test(value)",
      output: 'export {}; run()\n;\n/name/.test(value)',
      errors: 1,
    },
    {
      code: "export {}; run();\nimport type { target } from 'pkg'\n[0].map(run)",
      output: 'export {}; run();\n\n[0].map(run)',
      errors: 1,
    },
    {
      code: "import type { target } from 'pkg'\nimport type Other from 'other'",
      output: "\nimport type Other from 'other'",
      errors: 1,
    },
    {
      code: "import type { target } from 'pkg'\nexport type Other = string",
      output: '\nexport type Other = string',
      errors: 1,
    },
    {
      code: "import type { target } from 'pkg'\nimport Other = require('other')",
      output: "\nimport Other = require('other')",
      errors: 1,
    },
    {
      code: "import type { target } from 'pkg'\nimport Other = Namespace.Member",
      output: 'export {};\nimport Other = Namespace.Member',
      errors: 1,
    },
    {
      code: "declare module 'ambient' { import type { target } from 'pkg'; }",
      output: "declare module 'ambient' {  }",
      errors: 1,
    },
    {
      code: "run();\nimport type { target } from 'pkg'\n'use client';\nexport {};",
      output: "run();\n\n'use client';\nexport {};",
      errors: 1,
    },
    {
      filename: 'global.d.ts',
      code: "import type { target } from 'pkg'\nexport as namespace Library",
      output: 'export {};\nexport as namespace Library',
      errors: 1,
    },
    {
      code: "import {type target,keep} from 'pkg'",
      output: "import {keep} from 'pkg'",
      errors: 1,
    },
    {
      code: "import { type keep, target } from 'pkg'",
      output: null,
      errors: 1,
    },
    {
      code: "import { type target } from 'pkg'",
      output: null,
      errors: 1,
    },
    {
      code: "import { target /* keep */ } from 'pkg'",
      output: null,
      errors: 1,
    },
    {
      code: "import type { target /* keep */ } from 'pkg'",
      output: null,
      errors: 1,
    },
    {
      code: "// @ts-expect-error Missing declaration\n\nimport type { target } from 'missing'\nexport {};",
      output: null,
      errors: 1,
    },
    {
      code: "/** @ts-ignore */\n// Keep the import when this directive targets it.\nimport type { target } from 'missing'",
      output: null,
      errors: 1,
    },
    {
      code: "// @ts-expect-error\nimport { target, keep } from 'pkg'",
      output: null,
      errors: 1,
    },
    {
      code: "// @ts-expect-error1\nimport { target, keep } from 'pkg'",
      output: null,
      errors: 1,
    },
    {
      code: "// @ts-ignore\nimport target from 'pkg'",
      output: null,
      errors: 1,
    },
    {
      code: "// @ts-expect-error\nexport {}; import target from 'pkg'",
      output: null,
      errors: 1,
    },
    {
      code: "// @ts-ignore\nrun();\nimport target from 'pkg'",
      output: "// @ts-ignore\nrun();\nimport 'pkg'",
      errors: 1,
    },
    {
      code: "import {\n  // @ts-expect-error\n  target,\n  keep,\n} from 'pkg'",
      output: null,
      errors: 1,
    },
    {
      code: "import {\n  /** @ts-ignore */\n  keep, target\n} from 'pkg'",
      output: null,
      errors: 1,
    },
    {
      code: "import {\n  // Mention @ts-ignore in a comment.\n  target, keep\n} from 'pkg'",
      output:
        "import {\n  // Mention @ts-ignore in a comment.\n   keep\n} from 'pkg'",
      errors: 1,
    },
    {
      code: "// This comment mentions @ts-expect-error.\nimport type { target } from 'pkg'",
      output: '// This comment mentions @ts-expect-error.\nexport {};',
      errors: 1,
    },
    {
      code: "import source target from './module.wasm';",
      output: null,
      errors: 1,
    },
    {
      code: "import defer * as target from 'pkg';",
      output: null,
      errors: 1,
    },
  ],
})

run({
  name: 'remove-imports-preserves-module-status',
  rule: defineTypedRule({
    meta: { fixable: 'code' },
    create({ sourceCode, report }) {
      return {
        Program(node) {
          assert.equal(node.sourceType, 'module')
          assert.ok(
            node.body.every(
              statement =>
                statement.type !== 'ExpressionStatement' ||
                statement.directive !== 'use client',
            ),
          )
        },
        ImportDeclaration(node) {
          for (const specifier of node.specifiers) {
            report({
              node: specifier,
              message: 'Remove this import.',
              fix: fixer => removeImportSpecifier(fixer, sourceCode, specifier),
            })
          }
        },
      }
    },
  }),
  config: {
    languageOptions: {
      sourceType: 'unambiguous',
      parserOptions: { lang: 'ts' },
    },
    recursive: true,
  },
  valid: ['export {};\nconst local = 1'],
  invalid: [
    {
      code: "export {}; run()\nimport type A from 'a';\nimport type B from 'b'\n[0].map(run)",
      output: 'export {}; run()\n;\n\n[0].map(run)',
      errors: 2,
    },
    {
      code: "import type A from 'a'\nimport type B from 'b'\nconst local = 1",
      output: '\nexport {};\nconst local = 1',
      errors: 2,
    },
    {
      code: "'use strict';\nimport type A from 'a'\nimport type B from 'b'\n'use client';\nexport {};",
      output: "'use strict';\n\n;\n'use client';\nexport {};",
      errors: 2,
    },
  ],
})
