# Repository Guidelines

## Project Structure & Module Organization

`oxlint-plugin-kit` provides TypeScript types and utilities for writing Oxlint JavaScript plugins. `src/index.ts` defines the main public API. Place AST, scope, and static-value helpers in `src/analysis/`, typed rule definitions in `src/rules/`, and token, comment, and fix helpers in `src/source-code/`. Shared type utilities live in `src/shared/`. `src/tester/vitest.ts` backs the public `oxlint-plugin-kit/vitest-tester` entry point. Tests live in `tests/`, API guides in `docs/`, and the repository’s local Oxlint rules in `scripts/oxlint.ts`.

## Build, Test, and Development Commands

- `pnpm install --frozen-lockfile` installs dependencies with the Node.js LTS version in `.node-version` and the pnpm version in `package.json`.
- `pnpm build` emits ESM bundles and declarations to `dist/` with tsdown. `pnpm dev` rebuilds on changes.
- `pnpm test` runs Vitest once. Use `pnpm test tests/analysis/scope.test.ts` to run one suite.
- `pnpm format:check`, `pnpm lint`, and `pnpm typecheck` run Oxfmt, Oxlint, and TypeScript checks. Use `pnpm format` to apply formatting. Run type-check scripts and `tsc` directly so their output and exit status are preserved.

## Coding Style & Naming Conventions

Use strict TypeScript and ESM. Follow Oxfmt’s two-space indentation, single quotes, trailing commas, and semicolon-free style. Use kebab-case filenames, camelCase functions, and PascalCase types. Use `import type` and `export type` for type-only symbols. Follow the local multiline JSDoc rule for top-level declarations in files such as `types.ts`.

## Testing Guidelines

Mirror the paths under `src/` for module suites, such as `tests/analysis/scope.test.ts`. Put local rule tests in `tests/scripts/` and cross-module CLI integration tests at the root of `tests/`. For rule changes, cover valid and invalid code, diagnostics, and exact fix output where applicable. Exercise JavaScript and TypeScript inputs and cover `create` and `createOnce` when behavior depends on the rule lifecycle. Use Vitest’s `expectTypeOf` for public type inference. CI has no numeric coverage threshold.

## Commit & Pull Request Guidelines

Use the history’s short, imperative commit subjects, such as `feat: add getImportedCalleePath and removeImportSpecifier`. Other prefixes in use include `docs:` and `chore:`. Target `main`, summarize changes and verification, and link related issues when available. Update the relevant `docs/` guide when public API behavior changes.
