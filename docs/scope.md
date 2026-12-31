# Scopes and imports

These helpers use the current file's Oxlint `SourceCode`. The scope lookup helpers use `getScope`, and `getImportReferences` uses `getDeclaredVariables`.

## `findVariable(scope, name)`

Searches a `Scope | null` and its enclosing scopes for a name. Returns the nearest Oxlint `Variable` or `undefined` when no scope declares it.

## `findReference(sourceCode, identifier)`

Looks up an exact `NodeOfType<'Identifier'>` occurrence by AST node identity. Returns Oxlint's `Reference`, including unresolved references, or `undefined` if the scope manager has no reference for that node.

## `getImportBinding(sourceCode, identifier)`

Resolves an identifier occurrence to its direct ES module import using Oxlint's scope analysis, which accounts for shadowing. Returns `ImportBinding | undefined`. Unresolved references, local bindings, and bindings with multiple definitions yield `undefined`.

| `ImportBinding` field | Type                                | Meaning                                                                                |
| --------------------- | ----------------------------------- | -------------------------------------------------------------------------------------- |
| `source`              | `string`                            | The module specifier as written in the import.                                         |
| `importedName`        | `string \| null`                    | The exported name, `'default'` for a default import, or `null` for a namespace import. |
| `localName`           | `string`                            | The name bound locally, including an import alias.                                     |
| `typeOnly`            | `boolean`                           | Whether the declaration or specifier uses TypeScript's `type` modifier.                |
| `specifier`           | `ESTree.ImportDeclarationSpecifier` | The AST node that declares the binding.                                                |

## `getImportReferences(sourceCode, specifier)`

Returns a `readonly Reference[]` for an `ESTree.ImportDeclarationSpecifier` in the current file. Unused imports, missing bindings, and ambiguous bindings yield an empty array.

## `getImportedCallee(sourceCode, node)`

Accepts an `ESTree.CallExpression` or `ESTree.NewExpression` and resolves its callee to a direct ESM value import. This includes statically named namespace members such as `fs['readFile']()`.

Returns `ImportedCallee | undefined`. An `ImportedCallee` has the `source`, `localName`, and `specifier` fields of `ImportBinding`, plus an `importedName: string` for the export or namespace member. When the callee has no supported import origin, including type-only or source-phase imports, the helper returns `undefined`.

## `getImportedCalleePath(sourceCode, node)`

Accepts an `ESTree.CallExpression` or `ESTree.NewExpression` and traces the callee through static member access and same-file `const` aliases to an ESM value import. Returns `ImportedCalleePath | undefined`.

`ImportedCalleePath` contains `source: string` and `path: [string, ...string[]]`. The first path segment is the exported name, including `'default'` for a default import. Later segments are static property names.

```js
import * as fs from 'node:fs'
import { promises as io } from 'node:fs'

const { readFile: read } = fs.promises

fs.promises.readFile('a.txt')
io.readFile('a.txt')
read('a.txt')
```

In a `CallExpression` visitor, `getImportedCalleePath(context.sourceCode, node)` returns `{ source: 'node:fs', path: ['promises', 'readFile'] }` for all three calls. It traces scope-resolved `const` aliases declared before their use, including nested object destructuring and computed keys with known `const` values.

The helper returns `undefined` for unresolved or ambiguous bindings, type-only or source-phase imports, dynamic keys, mutable aliases, and bindings traced through array patterns, defaults, or rest properties. The result describes the syntax in the current file. Runtime property changes and re-exports in other files are outside the analysis.

## `getImportedExpressionPath(sourceCode, expression)`

Applies the same tracing to any `ESTree.Expression`. Pass an initializer such as `api.run` in `const handler = api.run`, an argument such as `api.run` in `register(api.run)`, or an expression in an export. The result is an `ImportedExpressionPath | undefined`. A reference to the namespace object itself has an empty path, as in `{ source: 'pkg', path: [] }` for `api` after `import * as api from 'pkg'`.

## `isConstDefinition(definition)`

Narrows a scope definition to a variable declarator with a `const` parent. This includes destructuring and loop bindings. Check the initializer separately.

## `getConstInitializer(identifier, sourceCode)` and `resolveExpression(expression, sourceCode)`

Given `const options = { enabled: true }; const alias = options; use(alias)`, calling `getConstInitializer` on the argument returns the identifier `options`. Calling `resolveExpression` follows both bindings and returns the original object expression, preserving its source range.

Both helpers remove parentheses and TypeScript wrappers and preserve optional chains. They follow a single earlier plain `const` definition in the same execution owner and initialization region. They skip directly exported declarations, destructuring, and bindings with subsequent or prior writes outside initialization. Except for primitive literals, template literals, and unary expressions, the binding must have a single read. This avoids following an object that another reference might mutate.

If a binding fails these checks, `getConstInitializer` returns `undefined` and `resolveExpression` stops at the current expression. Alias traversal stops after 256 steps.

## `isGlobalIdentifier(node, sourceCode, name?, options?)` and `getGlobalName(node, sourceCode, options?)`

Use `isGlobalIdentifier(node, sourceCode, 'fetch')` to check a direct global reference. Imports, local bindings, and non-reference identifiers such as property names are excluded. Both helpers require resolved globals by default. Pass `{ allowUnresolved: true }` to also accept undeclared references.

`getGlobalName` also follows local constant aliases, including repeated reads, and static members of global objects. With `globalThis` configured, `globalThis.fetch`, `globalThis['fetch']`, and `request` after `const { fetch: request } = globalThis` all resolve to `'fetch'`. A shadowed global object or a destructuring default yields `undefined`.

```ts
import { getGlobalName } from 'oxlint-plugin-kit'

// Inside a CallExpression visitor for self.fetch(url) in a worker.
const name = getGlobalName(node.callee, context.sourceCode, {
  globalObjects: ['globalThis', 'self'],
})
```

The `globalObjects` field in `GlobalNameOptions` replaces the default list of `globalThis` and `window`. The selected objects still undergo the same scope checks.

## `getCapturedReferences(node, sourceCode)`

Returns a read-only array of Oxlint `Reference` objects for reads of outer bindings in a function declaration, function expression or arrow function. Each occurrence retains its own identifier and source range. Captures include imports, JSX component references, read-modify-write operations and reads in nested closures that refer outside the inspected function.

```ts
import { getCapturedReferences } from 'oxlint-plugin-kit'

// For const limit = 3; const check = (n: typeof limit) => n < limit
const reads = getCapturedReferences(node, context.sourceCode)
reads.map(ref => ref.identifier.name) // ['limit']
```

The type query in the parameter annotation is excluded. A runtime `typeof limit` counts as a read. Parameters and local bindings of the inspected function, write-only assignments, predefined globals and unresolved references are excluded.

## `getReferencesInRange(sourceCode, target)`

Pass a ranged node, a token or a readonly `[start, end]` pair of source offsets. Empty, reversed, non-integer and out-of-bounds ranges return an empty array. The result is a `readonly Reference[]` in source order. Only identifiers fully contained in the half-open range are included. Repeated uses of a name remain separate.

The query includes nested scopes, writes, type references recorded by Oxlint and unresolved names. Use `reference.isRead()` to filter reads and `reference.resolved` to compare bindings. Use `getCapturedReferences` for reads that cross a function boundary.

```ts
import { getReferencesInRange } from 'oxlint-plugin-kit'

// Inside an ObjectExpression visitor for { x, run: () => send(x) }.
const refs = getReferencesInRange(context.sourceCode, node)
refs.map(ref => ref.identifier.name) // ['x', 'send', 'x']
```

## `getNodeDependencies(node, sourceCode, options?)`

Returns a `readonly Variable[]` of external bindings read in the subtree, ordered by first included read. It compares binding identities and counts each binding once. Use `getReferencesInRange` when each occurrence matters.

```ts
import { getNodeDependencies } from 'oxlint-plugin-kit'

// For the last declarator in const a = 1, b = 2, x = [() => a, b, a].
const all = getNodeDependencies(node, context.sourceCode)
const eager = getNodeDependencies(node, context.sourceCode, {
  includeDeferred: false,
})
all.map(variable => variable.name) // ['a', 'b']
eager.map(variable => variable.name) // ['b', 'a']
```

Imports and read-modify-write operations count. A JSX tag such as `<UI.Button />` reads the binding for `UI`. Intrinsic tags such as `<div />` contribute no binding. Both this helper and `getCapturedReferences` skip ambient declarations and erased field or member syntax. A concrete class still reads its base class and computed keys.

TypeScript legacy decorators on `abstract` and `declare` fields run at class definition and receive the field key. Both helpers include external reads in the decorator and the computed key, while skipping type arguments and annotations. For example, these fields contribute the following direct dependencies when inspected as part of a class.

| Field                                | Dependencies         |
| ------------------------------------ | -------------------- |
| `declare [key]: T`                   | None                 |
| `@d<T>(token) declare value: T`      | `d`, `token`         |
| `@d<T>(token) declare [key]: T`      | `d`, `token`, `key`  |
| `@d(token) abstract [keys.field]: T` | `d`, `token`, `keys` |

Local declarations within the inspected node, pure writes, type-only references, unresolved names and predefined globals are excluded. Dependencies are direct. For `const a = 1, b = a, c = b`, the declarator for `c` depends only on `b`.

`NodeDependenciesOptions.includeDeferred` defaults to `true`. Set it to `false` to apply [the deferred function check](./ast.md#isinsidedeferredfunctionnode-boundary) with the inspected node as the exclusive boundary. For `const f = () => a`, inspecting the declarator skips the read of `a`, while inspecting the arrow itself includes it. Direct call arguments may run synchronously and remain included. This option filters reads by syntax. For example, a class declaration includes `token` in `constructor(@inject(token) x = fallback)` but skips `fallback`. A directly invoked generator includes its parameter defaults and skips reads in its body.
