# Fixes

Pass the Oxlint `Fixer` from a report's fix callback and the current file's `SourceCode` to these helpers. Set `meta.fixable` on the rule that reports the fix. Each helper returns edits as `Fix[]` in source order or `undefined` when it cannot make the requested edit.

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
