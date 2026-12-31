# AST and expressions

## Node types

| Type               | Meaning                                                                                                                                            |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `NodeType`         | The union of Oxlint ESTree node discriminants, equivalent to `ESTree.Node['type']`.                                                                |
| `NodeOfType<Type>` | The AST node shapes matching a discriminant or union of discriminants. It also narrows nodes that share an interface across several discriminants. |
| `LiteralOf<Value>` | The literal node shapes for a value type or union of value types. Use `RegExp` for regular expression literals and `null` for null literals.       |

```ts
import type { LiteralOf, NodeOfType } from 'oxlint-plugin-kit'

type FunctionNode = NodeOfType<
  'FunctionDeclaration' | 'ArrowFunctionExpression'
>
type StringLiteral = LiteralOf<string>
```

## `isNodeOfType(node, type)`

Checks an `ESTree.Node | null | undefined` against the given `NodeType`. A single literal discriminant narrows the node to `NodeOfType<Type>`. A dynamically selected discriminant returns a boolean without narrowing.

```ts
import { isNodeOfType } from 'oxlint-plugin-kit'

// Inside a VariableDeclarator visitor.
if (isNodeOfType(node.init, 'Identifier')) {
  const initializerName = node.init.name
}
```

## `findAncestor(node, type)`

Walks up from the parent of an `ESTree.Node` and returns the nearest ancestor with the given `NodeType` as `NodeOfType<Type>`. Returns `undefined` when no ancestor matches.

## `getExecutionOwner(node)`

Returns the nearest enclosing function or program. The search starts at the parent, so passing a function node returns its outer owner. Passing the program returns the program itself.

## `isImmediatelyInvoked(node)`

Returns `true` when the node is the callee of a call (including an optional call) or a `new` expression. Parentheses and TypeScript wrappers are transparent. For the arrow in `(() => work())()` the result is `true`. For the arrow in `run(() => work())` or `(() => work()).call(null)` it is `false`.

## `isInsideDeferredFunction(node, boundary)`

Walks from the parent of `node` up to, but excluding, the supplied ancestor. Returns `true` for an intervening function declaration, method, or stored function expression, including arrows. Passing the same node twice returns `false`.

The search continues through immediately invoked functions and callbacks passed directly to a call, since the callee may run them synchronously. It also follows the final operand of a sequence and recognizes inline template tags. The narrower `isImmediatelyInvoked` checks only the direct callee.

When `call` or `apply` serves as a callee or template tag, the function must remain its receiver. Parentheses, optional chains and TypeScript wrappers preserve that relationship even when nested. A comma can detach the method. In `(0, (() => read()).call)(null)`, the call throws before reaching `read()`.

With the variable declarator as the boundary, the results for `read()` are:

| Initializer                                    | Result  |
| ---------------------------------------------- | ------- |
| `const x = (() => read())()`                   | `false` |
| `const x = (0, () => read())()`                | `false` |
| `const x = (() => read()).call(null)`          | `false` |
| `const x = (() => read()).apply(null, [])`     | `false` |
| `` const x = (() => read())`text` ``           | `false` |
| `const x = ((() => read())?.call!)(null)`      | `false` |
| `const x = ((() => read())?.apply!)(null, [])` | `false` |
| `` const x = (() => read()).call`text` ``      | `false` |
| `` const x = (() => read()).apply`text` ``     | `false` |
| `const x = (function* () { yield read() })()`  | `true`  |
| `const x = items.map(() => read())`            | `false` |
| `const x = () => (() => read())()`             | `true`  |
| `const x = new Task(() => read())`             | `true`  |

A generator call initializes its parameters and defers the body until iteration. A TypeScript parameter decorator runs at class definition, so the search skips the decorated method and continues through any enclosing functions. Default parameter values still belong to the method.

This syntax check does not track suspension at `await`, aliases or API-specific scheduling. It treats timer callbacks as potentially synchronous and constructor arguments as deferred, even for a native `Promise` executor. Check the callee binding separately when those distinctions matter. Compare `getExecutionOwner` results when every nested function should count.

## `isWriteTarget(member)`

Checks whether a member is assigned, updated, deleted, or used as a loop or destructuring target. In `obj.inner.x = value`, only `obj.inner.x` is written. In `({ [obj.key]: obj.x = obj.default } = input)`, only `obj.x` is written. For identifier writes, use `findReference(sourceCode, identifier)?.isWrite()`.

## `unwrapExpression(node, options?)`

Accepts an `ESTree.Node` and removes enclosing parentheses and TypeScript wrappers such as assertions, non-null assertions, instantiation expressions, and `satisfies` expressions. It preserves optional chains and keeps the input type for nodes without supported wrappers.

Pass `{ unwrapChain: true }` to also remove `ChainExpression` wrappers. For `obj?.x`, the result is a `MemberExpression` whose `optional` flag remains set.

## `getStaticPropertyName(node, sourceCode?)`

Accepts a member expression, object property, or class accessor, method, or field. Returns a public property name as a string. Computed keys use `getStaticValue`, so `fs['read' + 'File']` resolves to `'readFile'`. Pass `context.sourceCode` to resolve `fs[key]` when `key` has a known value. Private names and dynamic keys produce `undefined`.

## `getStaticValue(node, sourceCode?)`

Evaluates an `ESTree.Expression` from its syntax and returns `StaticValue | undefined`. A `StaticValue` has a `value` field of type `string | number | bigint | boolean | null | undefined`. A known `undefined` is wrapped as `{ value: undefined }`, as in `void 0`.

The evaluator handles primitive literals, untagged templates with known substitutions, unary `!`, `typeof`, `void`, `+`, `-`, and `~`, and short-circuiting logical and conditional expressions. It also handles primitive arithmetic, string concatenation, bitwise operations, and comparisons. For example, `10 * 1000` returns `{ value: 10000 }`.

Pass `context.sourceCode` to follow simple `const` bindings with a known initializer. The evaluator checks the actual binding, declaration order, and writes. Destructured bindings, uses in a different `switch` case, and uses across a hoisted function boundary are outside this analysis. With one argument, evaluation uses syntax alone.

Both forms return `undefined` when evaluation exceeds 256 nested expression visits. Scoped evaluation also limits total work and result sizes.

BigInt exponentiation and shifts, unsupported operations, and operations that would throw return `undefined`.

## `hasSideEffect(node)`

Returns `true` if evaluating an `ESTree.Expression` may have an effect, throw, or cannot be classified. It returns `false` for expressions known to be safe to evaluate, such as primitive literals and array literals whose elements are safe to evaluate. Array and object nesting counts toward the same depth limit as `getStaticValue`. Exceeding that limit returns `true`.

## `getStaticString(node, sourceCode?)`

Uses `getStaticValue` and returns only string results, including the empty string. Numbers, other primitives and unknown expressions return `undefined`. Pass scope information to resolve constants in expressions such as template substitutions.

## `getStaticObject(node, sourceCode?)` and `getStaticObjectProperty(object, name)`

A `StaticObject` retains the original object expression in `node`, a read-only map of known property nodes in `properties`, and a `complete` flag. Pass scope information to follow [local constants](./scope.md) and evaluate computed keys. Property values can be dynamic.

```ts
import { getStaticObject, getStaticObjectProperty } from 'oxlint-plugin-kit'

// For the initializer in const config = { enabled: true, ...input, timeout: delay() }
const object = getStaticObject(initializer, context.sourceCode)
const result = getStaticObjectProperty(object, 'timeout')
if (result.kind === 'known') {
  context.sourceCode.getText(result.property) // 'timeout: delay()'
}
getStaticObjectProperty(object, 'enabled').kind // 'unknown'
```

The last definition wins. An unknown computed key or spread invalidates earlier properties. Later explicit keys remain known, including those from partial spreads. A `StaticObjectProperty` has kind `missing` only when the map is complete and the key is absent. Looking up a key on an unavailable object returns `unknown`.

Accessors, keys named `__proto__`, and non-object expressions return `undefined`. Traversal allows 256 nested spreads and 1,024 property entries across the traversal. A spread that exceeds either limit is treated as unknown. An oversized root object returns `undefined`.

## `getNodeDecorators(node)`

Accepts any `ESTree.Node` and returns its directly attached decorators as `readonly ESTree.Decorator[]` in source order. Nodes without decorators return an empty array. Treat the array as read-only because it can belong to the AST.

Inspect each declaration, member, or parameter separately. For `export @sealed class Service {}`, pass the class declaration. For a decorated TypeScript parameter property, pass the `TSParameterProperty` node.

## `getDecoratorName(decorator, sourceCode?)`

Returns the local identifier or dotted member path of a decorator, excluding the leading `@`, type arguments, and arguments of one factory call. Parentheses and TypeScript expression wrappers are transparent. Supply `context.sourceCode` to resolve constants in computed keys.

| Decorator                                               | Result           |
| ------------------------------------------------------- | ---------------- |
| `@sealed`                                               | `'sealed'`       |
| `@route('/users')`                                      | `'route'`        |
| `@api.http.get<Path>()`                                 | `'api.http.get'` |
| `@(api[key])` with `const key = 'get'` and scope access | `'api.get'`      |
| `@(factory().get)` or `@(api[unknownKey])`              | `undefined`      |

The path must start with an identifier. Private, empty, and dotted keys return `undefined` to keep each segment distinct. Names follow local spelling, so an imported alias keeps its local name.

```ts
import { getDecoratorName, getNodeDecorators } from 'oxlint-plugin-kit'

// Inside a MethodDefinition visitor for @logged @api.get('/') list() {}.
const names = getNodeDecorators(node).map(decorator =>
  getDecoratorName(decorator, context.sourceCode),
)
// ['logged', 'api.get']
```

## `getMemberCall(node, sourceCode?)`

Takes a `CallExpression` and returns a `MemberCall` with the member node (`callee`), its original receiver (`object`), and a static public property name (`name`). Pass scope information for computed keys such as `obj[key]()` after `const key = 'run'`.

```ts
import { getMemberCall } from 'oxlint-plugin-kit'

// Inside a CallExpression visitor for controller?.abort().
const call = getMemberCall(node, context.sourceCode)
if (call?.name === 'abort') {
  context.sourceCode.getText(call.object) // 'controller'
  call.callee.optional // true
  node.optional // false
}
```

For `controller.abort?.()`, the call is optional and the member access is unconditional. Parentheses and TypeScript wrappers around the callee are removed. Private names, dynamic keys, standalone calls and detached calls such as `(0, obj.run)()` return `undefined`.

## `getFunctionReturnExpression(node)`

Returns the original expression for a concise arrow function or the argument of a final `return` in a function declaration, function expression or arrow function. Only directives and `const` declarations may precede the return. The helper preserves TypeScript wrappers and source ranges.

| Input                                    | Result            |
| ---------------------------------------- | ----------------- |
| `() => ({ enabled: true })`              | Object expression |
| `function f() { const x = 1; return x }` | Identifier `x`    |
| `() => { if (flag) return a; return b }` | `undefined`       |
| `() => { return }`                       | `undefined`       |

For async functions and generators, the expression describes the written return argument. Check `node.async` and `node.generator` when reasoning about promises or iterators.

## `isDefinitelyNonCallable(node, sourceCode?)`

Checks whether an expression produces a value that cannot be called as an ordinary function. It recognizes literals, arrays, objects, undecorated class expressions, template literals, unary expressions and statically evaluated primitives. With scope access it also follows [local constant aliases](./scope.md) and recognizes unshadowed `undefined`, including an unresolved reference to that name.

Use this predicate for diagnostics where unknown values should be accepted. For example, `({ call: fn })` returns `true`, while both `() => 1` and `getHandler()` return `false`.

## `partitionNodes(nodes, shouldSplit)`

Splits a readonly list of AST nodes into contiguous groups. The callback receives the previous node, the current node, and the current node's zero-based index in the input. Return `true` to start a group with the current node. The first comparison uses index 1.

```ts
import { getLinesBetween, partitionNodes } from 'oxlint-plugin-kit'

// Inside a Program visitor for "a(); b();\n\nc()".
const groups = partitionNodes(
  node.body,
  (left, right) => getLinesBetween(left, right, context.sourceCode) > 0,
)
groups.map(group => group.length) // [2, 1]
```

The result contains new arrays of the original nodes in input order, preserving the element type. Empty input returns `[]`. A singleton returns one group. Neither case calls the predicate.
