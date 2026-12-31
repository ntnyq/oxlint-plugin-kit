# oxlint-plugin-kit

[![CI](https://github.com/ntnyq/oxlint-plugin-kit/workflows/CI/badge.svg)](https://github.com/ntnyq/oxlint-plugin-kit/actions)
[![NPM VERSION](https://img.shields.io/npm/v/oxlint-plugin-kit.svg)](https://www.npmjs.com/package/oxlint-plugin-kit)
[![NPM DOWNLOADS](https://img.shields.io/npm/dy/oxlint-plugin-kit.svg)](https://www.npmjs.com/package/oxlint-plugin-kit)
[![LICENSE](https://img.shields.io/github/license/ntnyq/oxlint-plugin-kit.svg)](https://github.com/ntnyq/oxlint-plugin-kit/blob/main/LICENSE)

TypeScript types and utilities for developing Oxlint JavaScript plugins and custom rules.

The kit builds on Oxlint's types, rule definitions, and ESLint compatibility helpers. Rules use the AST, `SourceCode`, scope analysis, and fixer provided by the host. [`@oxlint/plugins`](https://github.com/oxc-project/oxc/tree/main/npm/oxlint-plugins) · [Writing JS plugins](https://oxc.rs/docs/guide/usage/linter/writing-js-plugins)

## Installation

```shell
npm install oxlint-plugin-kit
```

```shell
yarn add oxlint-plugin-kit
```

```shell
pnpm add oxlint-plugin-kit
```

## Usage

This rule reports `throw 'failed'` and other throw statements whose argument can be evaluated to a string. `NodeOfType` types the visitor node, `getStaticValue` evaluates the argument, and `defineTypedRule` infers the message ID from `meta.messages`.

```ts
import { defineTypedRule, getStaticValue } from 'oxlint-plugin-kit'
import type { NodeOfType } from 'oxlint-plugin-kit'

export const noThrowString = defineTypedRule({
  meta: {
    messages: {
      throwString: 'Throw an Error object instead of a string.',
    },
  },
  create(context) {
    return {
      ThrowStatement(node: NodeOfType<'ThrowStatement'>) {
        if (typeof getStaticValue(node.argument)?.value === 'string') {
          context.report({
            node,
            messageId: 'throwString',
          })
        }
      },
    }
  },
})
```

## Agent skill

Install the [oxlint-plugin-kit skill](./skills/oxlint-plugin-kit/SKILL.md) to help your coding agent choose APIs when writing and testing custom Oxlint or ESLint rules.

```shell
npx skills add ntnyq/oxlint-plugin-kit
```

Tell the agent which linter you use, what the rule should report, and which cases it should allow. The [examples](./skills/oxlint-plugin-kit/references) cover AST traversal, scope analysis, import tracking, static evaluation, Vue scripts, and automated fixes. Try this prompt in Codex.

> Use $oxlint-plugin-kit to write an Oxlint rule that flags calls to `readFileSync` from `node:fs`. Test aliased imports and namespace imports, and allow local functions named `readFileSync`.

## Documentation

See the [documentation](https://github.com/ntnyq/oxlint-plugin-kit/blob/main/docs/README.md) for rule definitions, API reference, and [rule testing with Vitest, Node.js, Bun, Mocha, Jest, or Rstest](./docs/tester.md).

Use [`oxlint-plugin-kit/vue`](https://github.com/ntnyq/oxlint-plugin-kit/blob/main/docs/vue.md) to analyze Vue API references, refs, computed functions, watch sources, lifecycle hooks, compiler macros, slots, destructured props, local registrations, and component options in scripts.

## References

- Everyday AST, token, and scope helpers. [`@eslint-community/eslint-utils`](https://github.com/eslint-community/eslint-utils)
- Source locations and inline directives. [`@eslint/plugin-kit`](https://github.com/eslint/rewrite/tree/main/packages/plugin-kit)
- Object-style and classic Vitest rule tests. [`eslint-vitest-rule-tester`](https://github.com/antfu-collective/eslint-vitest-rule-tester)

## Development

Install the Bun version pinned in [`.bun-version`](./.bun-version) before running `pnpm release:check`. It includes `pnpm check:references`, which runs the Bun adapter examples. CI and the release workflow both read the version from this file.

```shell
pnpm install
pnpm release:check
pnpm build
pnpm pack --dry-run
```

Run `pnpm check:references` with Node.js 24 and Bun installed to build the package and verify the [skill references](./skills/oxlint-plugin-kit/references). CI runs the same checks on Ubuntu. Each public export needs a named import used in a TypeScript example from its own entry point. The checker reads the built JavaScript and declarations, type-checks the examples and runs both JavaScript and TypeScript tests.

Use a standalone `ts` or `js` fence for each test. The checker selects the runner from the tester import and defaults to Node.js. In [the tester guide](./skills/oxlint-plugin-kit/references/testers.md), `js fixture` supplies the shared `cases.mjs` module and `ts adapters` runs the same typed suite against all six adapters.

Exercise utilities in real rules against JavaScript and TypeScript inputs. Cover both rule lifecycles where applicable, including per-file state for `createOnce`.

## Credits

The implementations of `mergeFixes`, `isRuleDisabledAt`, `getNodeRangeWithComments`, `getReferencesInRange`, `getLinesBetween`, `isNodeOnSingleLine`, `isImmediatelyInvoked`, `isInsideDeferredFunction`, `getDecoratorName`, and `getNodeDecorators` draw on the [source code of `eslint-plugin-perfectionist`](https://github.com/azat-io/eslint-plugin-perfectionist/tree/f94dc9d/utils).

The same plugin inspired the dependency analysis in `getNodeDependencies`, grouping in `partitionNodes`, and fix reuse in `createSharedFix`.

## License

[MIT](./LICENSE) License © 2026-PRESENT [ntnyq](https://github.com/ntnyq)
