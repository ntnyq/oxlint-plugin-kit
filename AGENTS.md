# Repository Guidelines

## Project Structure & Module Organization

`oxlint-plugin-kit` provides TypeScript types and utilities for writing Oxlint JavaScript plugins. `src/index.ts` defines the main public API. Place AST, scope, and static-value helpers in `src/analysis/`, typed rule definitions in `src/rules/`, and token, comment, and fix helpers in `src/source-code/`. Shared type utilities live in `src/shared/`. `src/tester/vitest.ts` backs the public `oxlint-plugin-kit/vitest-tester` entry point. Tests live in `tests/` and API guides in `docs/`.

## Build, Test, and Development Commands

- `pnpm install --frozen-lockfile` installs dependencies with the Node.js LTS version in `.node-version` and the pnpm version in `package.json`.
- `pnpm build` emits ESM bundles and declarations to `dist/` with tsdown. `pnpm dev` rebuilds on changes.
- `pnpm test` runs Vitest once. Use `pnpm test tests/analysis/scope.test.ts` to run one suite.
- `pnpm check:references` rebuilds the package, checks public API coverage, type-checks TypeScript examples, and runs the skill's JavaScript and TypeScript examples against the local build.
- `pnpm release:check` runs `format:check`, `lint`, `typecheck`, `check:references`, and `test` in that order and stops at the first failure.
- Install the Bun version pinned in [`.bun-version`](./.bun-version) before running `pnpm release:check` or `pnpm check:references`. Update the runtime version only in `.bun-version`. CI and the release workflow both read it directly.
- `pnpm format:check`, `pnpm lint`, and `pnpm typecheck` run Oxfmt, Oxlint, and TypeScript checks. Use `pnpm format` to apply formatting. Run type-check scripts and `tsc` directly so their output and exit status are preserved.

## Coding Style & Naming Conventions

Use strict TypeScript and ESM. Follow Oxfmt’s two-space indentation, single quotes, trailing commas, and semicolon-free style. Use kebab-case filenames, camelCase functions, and PascalCase types. Use `import type` and `export type` for type-only symbols. Follow the `ntnyq/require-top-level-jsdoc` rule for top-level declarations in files such as `types.ts`.

### Function Naming

Use a verb that describes the operation and name the subject when it clarifies the call site. Apply this convention to public APIs, internal helpers, and nested functions. Short verbs such as `visit` and `compare` work when the surrounding scope makes the subject clear.

- Use `get` to retrieve a value, node, or analysis result, as in `getStaticObjectFields`.
- Use `is` to test a condition, as in `isPropRequired`. Document when the result can be `undefined` for an unknown condition.
- Use `resolve` to follow references, aliases, module paths, or types, as in `resolveTypeReference`.
- Use `find` to search for a matching item, as in `findAncestor`.
- Use `create` to construct an object or function, as in `createTypeLookup`.
- Use `analyze` to examine a construct and return related findings, as in `analyzeMacro`.
- Use `merge` or `combine` to bring multiple results together, as in `mergeEntries` and `combineShapes`.

## Testing Guidelines

Mirror the paths under `src/` for module suites, such as `tests/analysis/scope.test.ts`. Put cross-module CLI integration tests at the root of `tests/`. For rule changes, cover valid and invalid code, diagnostics, and exact fix output where applicable. Exercise JavaScript and TypeScript inputs and cover `create` and `createOnce` when behavior depends on the rule lifecycle. Use Vitest’s `expectTypeOf` for public type inference. CI has no numeric coverage threshold.

## Commit & Pull Request Guidelines

Use the history’s short, imperative commit subjects, such as `feat: add getImportedCalleePath and removeImportSpecifier`. Other prefixes in use include `docs:` and `chore:`. Target `main`, summarize changes and verification, and link related issues when available. Update the relevant `docs/` guide when public API behavior changes.

## Rules

When adding or modifying source code or dotenv files, follow the [comment guidelines](.agents/rules/comments.md) and use the global `$add-comments` skill.

When changing `src/`, review `skills/oxlint-plugin-kit/SKILL.md` and its references for affected API choices, signatures, behavior, and examples. Update the relevant skill files in the same change when needed. Rebuild the package, run affected examples against the local build, and type-check their TypeScript blocks.

After changing any public API or any file under `skills/oxlint-plugin-kit/references/`, you must run `pnpm check:references` before completing the change. This requirement also applies to documentation-only edits in that directory.
