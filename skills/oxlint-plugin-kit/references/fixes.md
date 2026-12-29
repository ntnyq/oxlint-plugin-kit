# Safe fixes

## Replace a single literal

Use the smallest node that preserves evaluation order and comments. For example, a project may require numeric separators to be removed from decimal integer literals. Replacing the literal leaves surrounding comments and the expression structure intact.

```ts
import { defineTypedRule } from 'oxlint-plugin-kit'
import { run } from 'oxlint-plugin-kit/node-tester'

const rule = defineTypedRule({
  meta: {
    fixable: 'code',
    messages: { separator: 'Remove decimal separators.' },
  },
  create(context) {
    return {
      Literal(node) {
        if (typeof node.value !== 'number') return
        const text = context.sourceCode.getText(node)
        if (!/^[0-9]+(?:_[0-9]+)+$/u.test(text)) return
        context.report({
          node,
          messageId: 'separator',
          fix: fixer => fixer.replaceText(node, text.replaceAll('_', '')),
        })
      },
    }
  },
})

run({
  name: 'plain-decimal',
  rule,
  valid: ['send(/* size */ 1000)', '0xff_ff', "'1_000'", '1_000n'],
  invalid: [
    {
      code: 'send(/* size */ 1_000)',
      errors: [{ messageId: 'separator' }],
      output: 'send(/* size */ 1000)',
    },
  ],
})
```

Before moving or deleting an expression, check `hasSideEffect`, optional chaining, and the call receiver. A known static value alone cannot establish that removing the expression is safe.

## Remove a duplicate string from a comma list

Assume a project defines `tags` as a list of unique string literals where order of first occurrence matters. Keep the first occurrence. Report one duplicate per pass so adjacent removals cannot compete for the same comma. Restrict edits to literal strings to avoid deleting expressions with side effects.

```ts
import { defineTypedRule, removeCommaSeparatedItem } from 'oxlint-plugin-kit'
import { run } from 'oxlint-plugin-kit/node-tester'

const rule = defineTypedRule({
  meta: {
    fixable: 'code',
    messages: { duplicate: 'Remove this duplicate tag.' },
  },
  create({ sourceCode, report }) {
    return {
      VariableDeclarator(node) {
        if (node.id.type !== 'Identifier' || node.id.name !== 'tags') return
        if (node.init?.type !== 'ArrayExpression') return
        const items = node.init.elements
        const seen = new Set<string>()
        for (const item of items) {
          if (item?.type !== 'Literal' || typeof item.value !== 'string')
            continue
          if (seen.has(item.value)) {
            report({
              node: item,
              messageId: 'duplicate',
              fix: fixer =>
                removeCommaSeparatedItem(fixer, sourceCode, item, items),
            })
            return
          }
          seen.add(item.value)
        }
      },
    }
  },
})

run({
  name: 'unique-tags',
  rule,
  valid: [
    "const tags = ['a','b']",
    "const tags = ['a',readTag()]",
    "const other = ['a','a']",
    "const tags = ['a',,'b']",
  ],
  invalid: [
    {
      code: "const tags = ['a','a','b']",
      errors: [{ messageId: 'duplicate' }],
      output: "const tags = ['a','b']",
    },
    {
      code: "const tags = ['a',,'a','b']",
      errors: [{ messageId: 'duplicate' }],
      output: "const tags = ['a',,'b']",
    },
    {
      code: "const tags = ['a','a'/* keep */,'b']",
      errors: [{ messageId: 'duplicate' }],
      output: "const tags = ['a',/* keep */'b']",
    },
  ],
})
```

Pass the original `elements` array, including holes. Filtering the siblings before passing them to the fixer changes which punctuation belongs to the item. For a known adjacent separator such as a union pipe, see [token-based removal](./tokens.md).

## Remove an unused named import while preserving module loading

This example targets the named export `legacy` from `pkg` in ordinary JavaScript modules. It checks the declaration and its references before editing. An empty result from `getImportReferences` alone can also mean binding resolution failed. The rule skips files where implicit references could come from JSX or templates.

```ts
import {
  defineTypedRule,
  getImportReferences,
  removeImportSpecifier,
} from 'oxlint-plugin-kit'
import type { RemoveImportSpecifierOptions } from 'oxlint-plugin-kit'
import { run } from 'oxlint-plugin-kit/node-tester'

const removal: RemoveImportSpecifierOptions = { preserveSideEffects: true }

const rule = defineTypedRule({
  meta: {
    fixable: 'code',
    messages: { unused: 'Remove the unused legacy binding.' },
  },
  create({ filename, sourceCode, report }) {
    if (!/\.m?js$/u.test(filename)) return {}
    return {
      ImportSpecifier(node) {
        const declaration = node.parent
        if (
          declaration.type !== 'ImportDeclaration'
          || declaration.source.value !== 'pkg'
        )
          return
        if (
          node.imported.type !== 'Identifier'
          || node.imported.name !== 'legacy'
        )
          return
        const variables = sourceCode.getDeclaredVariables(node)
        if (variables.length !== 1) return
        const defs = variables[0]?.defs
        if (defs?.length !== 1 || defs[0]?.node !== node) return
        if (getImportReferences(sourceCode, node).length) return
        report({
          node,
          messageId: 'unused',
          fix: fixer => removeImportSpecifier(fixer, sourceCode, node, removal),
        })
      },
    }
  },
})

run({
  name: 'unused-legacy-import',
  rule,
  valid: [
    { filename: 'a.js', code: "import { legacy as run } from 'pkg'; run()" },
    { filename: 'a.js', code: "import { legacy } from 'other'" },
    { filename: 'a.js', code: "import 'pkg'" },
    { filename: 'a.js', code: "import {keep} from 'pkg'" },
  ],
  invalid: [
    {
      filename: 'a.js',
      code: "import {legacy,keep} from 'pkg'",
      errors: [{ messageId: 'unused' }],
      output: "import {keep} from 'pkg'",
    },
    {
      filename: 'a.mjs',
      code: "import { legacy as old } from 'pkg'",
      errors: [{ messageId: 'unused' }],
      output: "import 'pkg'",
    },
    {
      filename: 'a.js',
      code: "// @ts-ignore\nimport { legacy } from 'pkg'",
      errors: [{ messageId: 'unused' }],
      output: null,
    },
  ],
})
```

The default `preserveSideEffects: true` keeps the module load when the last runtime binding disappears. For a declaration-level type import, the helper can remove the declaration or retain `export {};` to preserve module scope. Only disable side-effect preservation when the rule explicitly permits dropping the module load.

The suppression case expects a diagnostic with no edit. If a helper returns `undefined`, propagate it from the fix callback. A fallback range deletion can lose comments, move a suppression to another statement, or change how the file is loaded.
