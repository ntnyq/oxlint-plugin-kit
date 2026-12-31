import assert from 'node:assert/strict'
import type { Variable } from '@oxlint/plugins'
import { expectTypeOf } from 'vitest'
import { defineTypedRule, getNodeDependencies } from '../../src'
import { run } from '../../src/tester/vitest'

run({
  name: 'direct external bindings of the last statement',
  rule: defineTypedRule({
    create({ sourceCode, settings }) {
      return {
        Program(program) {
          const node = program.body.at(-1)

          assert.ok(node)

          const all = getNodeDependencies(node, sourceCode)
          const eager = getNodeDependencies(node, sourceCode, {
            includeDeferred: false,
          })

          expectTypeOf(all).toEqualTypeOf<readonly Variable[]>()
          assert.deepEqual(
            all.map(variable => variable.name),
            settings['all'] ?? [],
          )
          assert.deepEqual(
            eager.map(variable => variable.name),
            settings['eager'] ?? settings['all'] ?? [],
          )
          assert.deepEqual(getNodeDependencies(program, sourceCode), [])
        },
      }
    },
  }),
  config: { languageOptions: { globals: { console: 'readonly' } } },
  valid: [
    'console.log(missing)',
    {
      code: 'import { d, token, key, type T } from "pkg"; abstract class A { @d<T>(token) abstract [key]: T }',
      filename: 'abstract-key.ts',
      settings: { all: ['d', 'token', 'key'] },
    },
    {
      code: 'import { d, token, keys, type T } from "pkg"; class A { @d<T>(token) declare [keys.field]: T }',
      filename: 'declared-key.ts',
      settings: { all: ['d', 'token', 'keys'] },
    },
    {
      code: 'import { d, key, other } from "pkg"; abstract class A { @d declare [key]: string; abstract [other]: string }',
      filename: 'mixed-fields.ts',
      settings: { all: ['d', 'key'] },
    },
    {
      code: 'const x = 1; const y = ((() => x)?.call!)(null)',
      filename: 'call.ts',
      settings: { all: ['x'] },
    },
    {
      code: 'const x = 1; const y = ((() => x)?.apply!)(null, [])',
      filename: 'apply.ts',
      settings: { all: ['x'] },
    },
    {
      code: 'const x = 1; const y = (() => x).call`tag`',
      settings: { all: ['x'] },
    },
    {
      code: 'const x = 1; const y = (() => x).apply`tag`',
      settings: { all: ['x'] },
    },
    {
      code: 'const x = 1; const y = (0, (() => x).call)`tag`',
      settings: { all: ['x'], eager: [] },
    },
    {
      code: 'import { d, token } from "pkg"; class A { @d(() => token) declare y: string }',
      filename: 'callback-decorator.ts',
      settings: { all: ['d', 'token'] },
    },
    {
      code: 'import { d, token, type T } from "pkg"; abstract class A { @d<T>(token) abstract x: T }',
      filename: 'abstract-decorator.ts',
      settings: { all: ['d', 'token'] },
    },
    {
      code: 'import { d, token, type T } from "pkg"; class A { @d<T>(token) declare y: T }',
      filename: 'declared-decorator.ts',
      settings: { all: ['d', 'token'] },
    },
    {
      code: 'import { d, token } from "pkg"; class A { @d({ read: () => token }) declare y: string }',
      filename: 'lazy-decorator.ts',
      settings: { all: ['d', 'token'], eager: ['d'] },
    },
    {
      code: 'const x = 1; const y = ((() => x)?.call)(null)',
      settings: { all: ['x'] },
    },
    {
      code: 'const x = 1; const y = (0, (() => x).apply)(null, [])',
      settings: { all: ['x'], eager: [] },
    },
    {
      code: 'const x = 1; const y = (() => x)`text`',
      settings: { all: ['x'] },
    },
    {
      code: 'import Foo from "foo"; const v = <Foo/>',
      filename: 'tag.jsx',
      settings: { all: ['Foo'] },
    },
    {
      code: 'import * as UI from "ui"; const v = <UI.Button/>',
      filename: 'tag.tsx',
      settings: { all: ['UI'] },
    },
    { code: 'const div = 1; const v = <div/>', filename: 'native.jsx' },
    {
      code: 'const Foo = 1; const v = (Foo) => <Foo/>',
      filename: 'shadow.tsx',
    },
    {
      code: 'class Base {}; declare class Child extends Base {}',
      filename: 'ambient.ts',
    },
    {
      code: 'const k=Symbol(); declare namespace N {class A { [k](): void }}',
      filename: 'ambient.ts',
    },
    {
      code: 'const k=Symbol(); class A { declare [k]: number }',
      filename: 'declare.ts',
    },
    {
      code: 'const k=Symbol(); abstract class A { abstract [k](): void }',
      filename: 'abstract.ts',
    },
    {
      code: 'const k=Symbol(); class Base {} class C extends Base { [k]() {} }',
      filename: 'runtime.ts',
      settings: { all: ['Base', 'k'] },
    },
    {
      code: 'const inject = () => {}, token = 1, fallback = 2; class A { constructor(@inject(token) public x = fallback) {} }',
      filename: 'decorated.ts',
      settings: {
        all: ['inject', 'token', 'fallback'],
        eager: ['inject', 'token'],
      },
    },
    {
      code: 'const x=1; const y=(function*(){yield x})()',
      settings: { all: ['x'], eager: [] },
    },
    {
      code: 'const x=1; const y=(0, () => x).apply(null, [])',
      settings: { all: ['x'] },
    },
    'const x = 1; const read = (x) => x',
    'const f = () => f()',
    'let x = 1; x = 2',
    { code: 'const a = 1, b = a; const x = b + b', settings: { all: ['b'] } },
    { code: 'let a = 1, b = 2; b += a + b', settings: { all: ['b', 'a'] } },
    {
      code: "import { read } from 'pkg'; const x = read()",
      settings: { all: ['read'] },
    },
    {
      code: 'const a = 1, b = 2; const x = [() => a, b, a]',
      settings: { all: ['a', 'b'], eager: ['b', 'a'] },
    },
    {
      code: 'const a = 1; const x = () => (() => a)()',
      settings: { all: ['a'], eager: [] },
    },
    {
      code: 'const a = 1; const x = (() => a)() + run(() => a)',
      settings: { all: ['a'] },
    },
    {
      code: 'const a = 1; function read(x = a) { const { y } = x; return y + a }',
      settings: { all: ['a'] },
    },
    {
      code: 'const a = 1; { const x = a; { const a = x; use(a) } }',
      settings: { all: ['a'] },
    },
    {
      code: "import type { T } from 'pkg'; const a = 1, b = 2; const x: T<typeof a> = typeof b",
      filename: 'reads.ts',
      settings: { all: ['b'] },
    },
    { code: 'const a = 1; type A = typeof a', filename: 'type.ts' },
    { code: 'const x = 1; export type { x }', filename: 'export.ts' },
  ],
  invalid: [],
})
