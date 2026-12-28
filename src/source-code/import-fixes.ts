import type { ESTree, Fix, Fixer, SourceCode, Span } from '@oxlint/plugins'
import { removeCommaSeparatedItem, removeSeparatedItem } from './list-fixes'
import type { FixSourceCode } from './list-fixes'
import {
  canContinueExpression,
  getTokenSpan,
  isComment,
  isPunctuator,
} from './tokens'

/**
 * Matches TypeScript suppression directives at the start of a comment line.
 * TypeScript recognizes these prefixes even without a trailing word boundary.
 */
const TS_SUPPRESSION = /^[\t */]*@ts-(?:expect-error|ignore)/mu

/**
 * Controls module loading when removing an import specifier.
 */
export interface RemoveImportSpecifierOptions {
  /**
   * Keep loading the module when its last value binding is removed. If the
   * import cannot be safely rewritten while preserving loading, skip the fix.
   * @default true
   */
  preserveSideEffects?: boolean
}

/**
 * Checks whether a specifier belongs to an inline TypeScript `type` import.
 *
 * @param specifier - The import binding to inspect.
 * @returns Whether the named specifier carries its own `type` modifier.
 */
function isInlineTypeImport(
  specifier: ESTree.ImportDeclarationSpecifier,
): boolean {
  return specifier.type === 'ImportSpecifier' && specifier.importKind === 'type'
}

/**
 * Removes a declaration, retaining a statement boundary if its neighbors could join.
 *
 * @param fixer - The Oxlint fixer that creates the edits.
 * @param sourceCode - Token and comment access for checking the deletion.
 * @param declaration - The import statement to remove.
 * @returns The edits in source order, or `undefined` if comments prevent a safe removal.
 */
function removeImportDeclaration(
  fixer: Fixer,
  sourceCode: FixSourceCode,
  declaration: ESTree.ImportDeclaration,
): Fix[] | undefined {
  if (sourceCode.getCommentsInside(declaration).length > 0) {
    return undefined
  }

  let otherImport: ESTree.ImportDeclaration | undefined
  const program = declaration.parent

  if (program.type === 'Program' && program.sourceType === 'module') {
    for (const statement of program.body) {
      if (statement === declaration) {
        continue
      }

      if (
        statement.type === 'ImportDeclaration'
        && statement.specifiers.length
      ) {
        otherImport ??= statement
      } else if (
        statement.type === 'ImportDeclaration'
        || statement.type === 'ExportAllDeclaration'
        || statement.type === 'ExportDefaultDeclaration'
        || statement.type === 'ExportNamedDeclaration'
        || statement.type === 'TSExportAssignment'
        || (statement.type === 'TSImportEqualsDeclaration'
          && statement.moduleReference.type === 'TSExternalModuleReference')
      ) {
        return [getImportDeclarationRemoval(fixer, sourceCode, declaration)]
      }
    }

    // TypeScript also needs a module marker in files with `export as namespace`.
    if (!otherImport) {
      return [fixer.replaceText(declaration, 'export {};')]
    }
  }

  const removal = getImportDeclarationRemoval(fixer, sourceCode, declaration)

  if (!otherImport) {
    return [removal]
  }

  // Anchor the edit inside the other import so simultaneous removals cannot delete both markers.
  const anchor = otherImport.range[0] + 1
  const preserveModule = fixer.replaceTextRange([anchor, anchor], '')

  return anchor < declaration.range[0]
    ? [preserveModule, removal]
    : [removal, preserveModule]
}

/**
 * Detects TypeScript suppressions that may become unused or change targets.
 *
 * @param sourceCode - Token access that includes comments.
 * @param declaration - The import that may be covered by a suppression.
 * @returns Whether a suppression precedes the import or appears inside it.
 */
function hasTypeScriptSuppression(
  sourceCode: FixSourceCode,
  declaration: ESTree.ImportDeclaration,
): boolean {
  // A directive covers the entire next line, even with multiple statements on it.
  const { line, column } = declaration.loc.start
  const offset = declaration.range[0] - column
  const start = { line, column: 0 }
  const lineStart: Span = {
    start: offset,
    end: offset,
    range: [offset, offset],
    loc: { start, end: start },
  }

  for (
    let comment = sourceCode.getTokenBefore(lineStart, {
      includeComments: true,
    });
    isComment(comment);
    comment = sourceCode.getTokenBefore(comment, { includeComments: true })
  ) {
    if (comment.loc.end.line < line && TS_SUPPRESSION.test(comment.value)) {
      return true
    }
  }

  return sourceCode
    .getCommentsInside(declaration)
    .some(comment => TS_SUPPRESSION.test(comment.value))
}

/**
 * Keeps a statement boundary when adjacent tokens could join after deletion.
 *
 * @param fixer - The Oxlint fixer that creates the edit.
 * @param sourceCode - Access to the declaration's neighboring tokens.
 * @param declaration - The import statement to remove.
 * @returns The edit that deletes the declaration or replaces it with a semicolon.
 */
function getImportDeclarationRemoval(
  fixer: Fixer,
  sourceCode: FixSourceCode,
  declaration: ESTree.ImportDeclaration,
): Fix {
  const before = sourceCode.getTokenBefore(declaration)
  const after = sourceCode.getTokenAfter(declaration)
  // A concurrent fix may rely on this import's semicolon to start a new statement.
  const needsBoundary =
    before
    && !isPunctuator(before, ';')
    && !isPunctuator(before, '{')
    && after
    && (canContinueExpression(after)
      || isPunctuator(sourceCode.getTokenBefore(after), ';'))

  return needsBoundary
    || (after?.type === 'String' && wouldCreateDirective(declaration, after))
    ? fixer.replaceText(declaration, ';')
    : fixer.remove(declaration)
}

/**
 * Keeps a bare string after an import from entering the directive prologue.
 *
 * @param declaration - The import statement being removed.
 * @param nextToken - The string token immediately following the import.
 * @returns Whether the string begins a standalone expression in the directive prologue after removal.
 */
function wouldCreateDirective(
  declaration: ESTree.ImportDeclaration,
  nextToken: Span,
): boolean {
  const program = declaration.parent

  if (program.type !== 'Program') {
    return false
  }

  for (const statement of program.body) {
    if (statement.range[0] >= nextToken.range[0]) {
      return (
        statement.range[0] === nextToken.range[0]
        && statement.type === 'ExpressionStatement'
        && statement.expression.type === 'Literal'
        && typeof statement.expression.value === 'string'
      )
    }

    if (
      statement.type !== 'ImportDeclaration'
      && (statement.type !== 'ExpressionStatement'
        || statement.directive === null)
    ) {
      return false
    }
  }

  return false
}

/**
 * Removes a binding from an ES module import. By default, removing the sole
 * binding from a regular value import leaves a side-effect import. A deletion
 * that would remove the last module marker leaves an empty export.
 * A TypeScript suppression before or inside the import prevents any edit.
 *
 * @param fixer - The Oxlint fixer supplied to the report's fix callback.
 * @param sourceCode - The current file's source code with token and comment access.
 * @param specifier - The import binding to remove.
 * @param [options] - Whether to preserve module loading when removing a value binding.
 * @returns The edits in source order, or `undefined` if the specifier is not
 *   part of an import or no safe edit is available under the selected policy.
 *
 * @example
 * ```typescript
 * import { removeImportSpecifier } from 'oxlint-plugin-kit'
 *
 * // Inside a rule with meta.fixable set to 'code', for import { register } from 'pkg'.
 * context.report({
 *   node: specifier,
 *   message: 'Remove the unused binding.',
 *   fix: fixer => removeImportSpecifier(fixer, context.sourceCode, specifier),
 * })
 * // With the default options, the fixed source is import 'pkg'.
 * ```
 */
export function removeImportSpecifier(
  fixer: Fixer,
  sourceCode: FixSourceCode & Pick<SourceCode, 'getFirstToken' | 'text'>,
  specifier: ESTree.ImportDeclarationSpecifier,
  options?: RemoveImportSpecifierOptions,
): Fix[] | undefined {
  const declaration = specifier.parent

  if (
    declaration.type !== 'ImportDeclaration'
    || !declaration.specifiers.includes(specifier)
    || hasTypeScriptSuppression(sourceCode, declaration)
  ) {
    return undefined
  }

  const { specifiers } = declaration
  const preserveSideEffects = options?.preserveSideEffects !== false
  const isTypeDeclaration = declaration.importKind === 'type'

  if (
    preserveSideEffects
    && !isTypeDeclaration
    && (isInlineTypeImport(specifier)
      ? specifiers.length === 1
      : specifiers.length > 1
        && specifiers.every(
          candidate => candidate === specifier || isInlineTypeImport(candidate),
        ))
  ) {
    // Inline type specifiers may leave a runtime import depending on TypeScript emit options.
    return undefined
  }

  if (specifiers.length > 1) {
    const first = specifiers[0]
    let removals: Fix[] | undefined

    if (
      specifiers.length === 2
      && first?.type === 'ImportDefaultSpecifier'
      && specifier.type === 'ImportSpecifier'
    ) {
      const comma = sourceCode.getTokenAfter(first)
      const close = sourceCode.getTokenAfter(specifier)
      const brace = isPunctuator(close, ',')
        ? sourceCode.getTokenAfter(close)
        : close

      if (isPunctuator(comma, ',') && isPunctuator(brace, '}')) {
        removals = removeSeparatedItem(
          fixer,
          sourceCode,
          getTokenSpan(comma, brace),
        )
      }
    } else {
      removals = removeCommaSeparatedItem(
        fixer,
        sourceCode,
        specifier,
        specifiers,
      )
    }

    if (!removals) {
      return undefined
    }

    // Overlap other binding edits on this declaration so the next fix sees the new binding list.
    const [start, end] = declaration.range
    let position = start
    let replacement = ''

    for (const removal of removals) {
      replacement += sourceCode.text.slice(position, removal.range[0])
      replacement += removal.text
      position = removal.range[1]
    }

    replacement += sourceCode.text.slice(position, end)

    return [fixer.replaceText(declaration, replacement)]
  }

  if (isTypeDeclaration || !preserveSideEffects) {
    return removeImportDeclaration(fixer, sourceCode, declaration)
  }

  if (declaration.phase === 'source' || declaration.phase === 'defer') {
    return undefined
  }

  const keyword = sourceCode.getFirstToken(declaration)
  const from = sourceCode.getTokenBefore(declaration.source)

  if (keyword?.value !== 'import' || from?.value !== 'from') {
    return undefined
  }

  const clause = getTokenSpan(keyword, from)

  if (sourceCode.getCommentsInside(clause).length > 0) {
    return undefined
  }

  return [
    fixer.replaceTextRange(
      [keyword.range[1], from.range[1]],
      from.range[1] === declaration.source.range[0] ? ' ' : '',
    ),
  ]
}
