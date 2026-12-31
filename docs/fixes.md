# Fixes

For removal helpers, pass the Oxlint `Fixer` from a report's fix callback and the current file's `SourceCode` to these helpers. Set `meta.fixable` on the rule that reports the fix. Each removal helper returns edits as `Fix[]` in source order or `undefined` when it cannot make the requested edit.

## `removeSeparatedItem(fixer, sourceCode, item, separator?)`

Removes an item covered by a complete source `Span` and, if supplied, an adjacent `PunctuatorToken` before or after it. Comments between the item and separator are preserved. A contiguous removal can leave a space to keep adjacent tokens separate. The helper returns `undefined` if the item contains a comment or the separator is non-adjacent.

## `removeCommaSeparatedItem(fixer, sourceCode, item, siblings)`

Removes an `ESTree.Node` from a comma-separated list and selects an adjacent comma when needed. Pass the complete parent list as `readonly (ESTree.Node | null)[]` in source order, retaining `null` entries for array holes.

The helper accounts for trailing commas, grouping parentheses, array holes, and surrounding comments. It returns `undefined` when the item is missing from the list, the syntax requires an item, or it cannot identify a safe edit.

For example, the helper skips an unparenthesized arrow parameter and skips a deletion that would leave a line break immediately after `return`, `throw`, or `using`. It also avoids changing the receiver of a call such as `(0, obj.method)()` when reducing a comma expression to one item.

When a list must retain an item, fixes for the same list overlap so each pass can recheck the remaining syntax. This keeps generic arrows valid in TSX when several type parameters are reported together.

## `removeImportSpecifier(fixer, sourceCode, specifier, options?)`

Removes an `ESTree.ImportDeclarationSpecifier` after the rule has determined that the binding can be removed.

```ts
import { removeImportSpecifier } from 'oxlint-plugin-kit'

context.report({
  node: specifier,
  message: 'Remove the unused import binding.',
  fix: fixer => removeImportSpecifier(fixer, context.sourceCode, specifier),
})
```

Removing the sole binding in `import { register } from 'pkg'` produces `import 'pkg'`. When rewriting a runtime import to a side-effect import, the fixer preserves the module literal and import attributes. Removing the last binding in an `import type` deletes the declaration. If this would remove the file's last top-level import or export, the fixer leaves `export {};` to preserve module scope.

The optional `RemoveImportSpecifierOptions` object has one field, `preserveSideEffects?: boolean`, which defaults to `true`. Pass `{ preserveSideEffects: false }` to delete the whole declaration when its last binding is removed.

The helper skips all edits to an import with a preceding or internal `@ts-expect-error` or `@ts-ignore` directive. This keeps a suppression attached to its target even when only one binding would be removed.

The helper also returns `undefined` if a comment would be lost or the requested edit cannot preserve module loading under the selected option. With the default settings, this includes removing the final binding from a source-phase or deferred import, as well as edits that leave only inline `type` specifiers or delete a sole inline `type` specifier. Inline type imports can affect emitted module loading depending on the TypeScript configuration.

Fixes can overlap when multiple bindings in one declaration or multiple module markers are being removed. Later passes see which bindings and declarations remain.

## `mergeFixes(sourceCode, fixes)`

Combines a `readonly Fix[]` into one `Fix` using offsets in the original text. The input order is preserved in the caller's array. The replacement spans the earliest start through the latest end, including unchanged text between edits. Other fixes in that gap can conflict with the merged fix.

Adjacent edits are allowed. Insertions at the same offset keep their input order and precede a replacement starting there. Empty input, overlapping edits, and reversed, fractional or out-of-bounds offsets return `undefined`. Edits that split a UTF-16 surrogate pair also return `undefined`.

```ts
import { mergeFixes } from 'oxlint-plugin-kit'

mergeFixes({ text: 'x + y' }, [
  { range: [4, 5], text: 'b' },
  { range: [0, 1], text: 'a' },
]) // { range: [0, 5], text: 'a + b' }
```

## `createSharedFix(createFix)`

Returns a fix callback for diagnostics that need the same replacement. The first call passes its `Fixer` to `createFix`. Later calls return the cached result, including `null` or `undefined`. If the factory throws, the original error propagates and the next call retries.

```ts
import { createSharedFix, mergeFixes } from 'oxlint-plugin-kit'

// Inside a visitor, after selecting the enabled statements to remove.
const fix = createSharedFix(fixer =>
  mergeFixes(
    context.sourceCode,
    statements.map(node => fixer.remove(node)),
  ),
)
for (const node of statements) {
  context.report({ node, message: 'Remove this statement.', fix })
}
```

Create a fresh callback for each group in each file, inside the visitor when using `createOnce`. Return one `Fix` or a no-fix result. Combine multiple edits with `mergeFixes` first. Exclude suppressed targets before building the replacement.

### Choose how to report multiple violations

For two enabled violations, the Oxlint 1.100.0 CLI integration tests produce these results. All four cases write the expected file, preserve the disabled statement and exit with code 0 on the second pass.

| Reporting strategy                                      | Initial diagnostics | Diagnostics after the first `--fix` | First exit code |
| ------------------------------------------------------- | ------------------: | ----------------------------------: | --------------: |
| Attach the same replacement to both reports             |                   2 |                                   1 |               1 |
| Attach the replacement only to the first of two reports |                   2 |                                   1 |               1 |
| Report the whole group once with one replacement        |                   1 |                                   0 |               0 |
| Give each report a separate, non-overlapping edit       |                   2 |                                   0 |               0 |

Use `createSharedFix` when every diagnostic should offer the same replacement and you want to compute it once. Each report still creates a diagnostic. Omitting the fix on later reports leaves those diagnostics active.

For a change that must be applied as a unit, such as reordering a list, **report the group once**. In this example, `statements` contains only enabled targets.

```ts
import { mergeFixes } from 'oxlint-plugin-kit'

const first = statements[0]
if (first) {
  context.report({
    node: first,
    message: 'Remove these statements.',
    fix: fixer =>
      mergeFixes(
        context.sourceCode,
        statements.map(node => fixer.remove(node)),
      ),
  })
}
```

When each change is safe on its own, **report each target with its own edit**. Keep the edit ranges disjoint.

```ts
for (const node of statements) {
  context.report({
    node,
    message: 'Remove this statement.',
    fix: fixer => fixer.remove(node),
  })
}
```
