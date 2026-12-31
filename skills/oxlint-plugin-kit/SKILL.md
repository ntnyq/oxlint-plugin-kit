---
name: oxlint-plugin-kit
description: Write, migrate, review, or test custom Oxlint and ESLint rules with oxlint-plugin-kit. Use for AST matching, scope and import analysis, static evaluation, Vue scripts, source locations, tokens, comments, JSDoc, and safe fixes. Skip routine lint configuration and individual lint warnings.
---

# Author custom lint rules

Start with a violation and its closest valid counterpart. Decide whether the distinction depends on syntax, binding identity, or a statically known value. A direct visitor is enough for an unconditional ban on a node such as `DebuggerStatement`.

## Choose the host

Inspect the project's installed versions, plugin entry, adjacent rules, parser, and test runner. Check the public exports and declarations of the installed kit before choosing helpers.

- [Oxlint](./references/oxlint.md) shows a complete rule that traces imported calls and tests nested paths.
- [ESLint adaptation](./references/eslint.md) shows how to use a compatible syntax helper with ESLint's native rule API and RuleTester.
- [Vue scripts](./references/vue.md) covers script boundaries and required props. Choose a worked example for [Vue API matching and naming](./references/vue-api.md), [reactivity](./references/vue-reactivity.md), [compiler macros](./references/vue-macros.md), [component declarations](./references/vue-components.md), or [TypeScript resolution](./references/vue-types.md).

For shared rules, keep host-specific reporting and scope access separate. Test the same boundary cases in each host.

## Define and test an Oxlint rule

- [Typed rule definitions](./references/rules.md) compares factory signatures and shows how to report a templated message with an optional suggestion.
- [Option inference](./references/options.md) derives a tuple from a schema and tests suite defaults, per-case overrides, and type inference.
- [The createOnce lifecycle](./references/create-once.md) shows how to reset state, skip files, and read file-specific options.
- [Test runners](./references/testers.md) provides a shared fixture and separate commands for Vitest, Node.js, Bun, Mocha, Jest, and Rstest. Choose the entry that matches the project's runner.

## Choose the smallest sufficient analysis

Choose a worked example by the distinction the rule needs to make. Each example includes an Oxlint rule and tests. Save its TypeScript block as a standalone `*.test.mts` file in a project with Oxlint and the kit installed. Run `node --test <file>` with a Node version that supports type stripping. The Oxlint tests use one-based lines and zero-based columns. ESLint RuleTester uses one-based columns.

- [AST traversal](./references/ast.md) distinguishes a property write from a read or a write inside a nested function. Use `isImmediatelyInvoked` for direct callees and `isInsideDeferredFunction` for execution boundaries, including generator bodies and parameter decorators. Treat `getNodeDecorators` results as read-only.
- [Expression analysis](./references/expressions.md) follows const initializers, checks callback returns and identifies arguments without side effects.
- [Scope analysis](./references/scope.md) distinguishes a captured variable from a shadowing parameter.
- [Import tracking](./references/imports.md) distinguishes a call to an imported function from passing it as a callback.
- [Static evaluation](./references/static-evaluation.md) distinguishes a missing option from an unknown value after a spread.

Import these helpers from `oxlint-plugin-kit`. Here `sc` denotes the current file's `context.sourceCode`. Keep the original source node for diagnostics.

| Question                                    | Helpers and decisions                                                                                                                                                                                                                                |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Which decorators?                           | Use `getNodeDecorators(node)` on the declaration, member, or parameter. Compare the full result of `getDecoratorName(decorator, sc)` as in [matching decorators](./references/ast.md#match-a-qualified-method-decorator).                            |
| Which method or property?                   | Use `getMemberCall(node, sc)` for a call, `getStaticPropertyName(node, sc)` for a property, and `isWriteTarget(member)` to distinguish writes.                                                                                                       |
| Which module supplied a call?               | Use `getImportedCallee(sc, node)` for direct bindings. Use `getImportedCalleePath(sc, node)` for aliases, destructuring, and nested members. Match the source and every path segment, including the length.                                          |
| Is the imported function passed as a value? | Use `getImportedExpressionPath(sc, expression)`. A default import begins with `'default'`. A namespace itself has an empty path.                                                                                                                     |
| Which import or reference?                  | Use `getImportBinding(sc, id)` for one direct reference and `getImportReferences(sc, specifier)` for uses of an import. An empty list can also mean resolution failed.                                                                               |
| Global or shadowed?                         | Use `isGlobalIdentifier(id, sc, name)` or `getGlobalName(node, sc)` for aliases and global object members. Set `allowUnresolved` only when undeclared names count.                                                                                   |
| Which scope?                                | Use `findVariable(sc.getScope(node), name)` for a lookup by name, `findReference(sc, id)` for a specific occurrence, `getReferencesInRange(sc, node)` for all occurrences, and `getCapturedReferences(fn, sc)` for captured bindings.                |
| Which external bindings are read?           | Use `getNodeDependencies(node, sc)` for distinct bindings, including JSX components, field decorators and their computed keys. Set `includeDeferred: false` to skip reads in nested deferred functions. See [scope analysis](./references/scope.md). |
| Which nodes belong together?                | Use `partitionNodes(nodes, shouldSplit)` to split adjacent nodes by blank lines, comments or a rule-specific boundary. See [AST traversal](./references/ast.md).                                                                                     |
| Which initializer?                          | Use `unwrapExpression` for TypeScript wrappers, `isConstDefinition` for declarations, `getConstInitializer` for one step, and `resolveExpression(expr, sc)` for safe alias chains. Check the returned node type.                                     |
| Which enclosing construct?                  | Narrow with `isNodeOfType`, find the nearest ancestor with `findAncestor`, and compare `getExecutionOwner` results to exclude nested functions. The latter starts at the parent.                                                                     |
| What does a function return?                | Use `getFunctionReturnExpression(fn)` for simple returns. Only report a definitely invalid call when `isDefinitelyNonCallable(expr, sc)` confirms it.                                                                                                |
| Is a value known?                           | Check `getStaticString(expr, sc)` against `undefined` to preserve empty strings. A known undefined value from `getStaticValue` is wrapped in `{ value: undefined }`.                                                                                 |
| Is an option missing?                       | Pass `getStaticObject(expr, sc)` to `getStaticObjectProperty(object, name)`. Report absence only for `missing`. Later spreads and computed writes can yield `unknown`.                                                                               |

## Inspect source text and plan fixes

Choose the source representation that preserves the information needed by the rule. Run each TypeScript block as a separate test file.

- [SourceCode and ranges](./references/source-code.md) distinguishes grouping parentheses from call delimiters and converts offsets to diagnostic locations. Use `isNodeOnSingleLine` for individual spans and `getLinesBetween` for gaps.
- [Tokens and punctuation](./references/tokens.md) finds an adjacent union separator and preserves intervening comments during removal.
- [Comments and directives](./references/comments.md) covers TODO markers, suppression reasons, `isRuleDisabledAt` checks on both sides of inline directives and `getNodeRangeWithComments` boundaries inside parentheses.
- [Declaration JSDoc](./references/jsdoc.md) associates documentation with exports and reports missing blocks at function headers.
- [Safe fixes](./references/fixes.md) covers literal replacement, comma lists with holes, unused import removal, combining edits with `mergeFixes`, and sharing one computed replacement with `createSharedFix`. For a clean first Oxlint pass, [report a group once or use independent edits](./references/fixes.md#choose-a-reporting-strategy).

## Verify the rule

Test aliases, shadowing, dynamic keys, TypeScript wrappers, and unknown values where relevant. Check diagnostic count, message ID, and source location. For fixes, assert exact output and run the result again. Run the project's focused tests and type check. State which distinctions the rule enforces and which inputs remain unresolved.
