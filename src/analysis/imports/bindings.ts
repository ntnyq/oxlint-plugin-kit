import type { ESTree, Reference, SourceCode, Variable } from '@oxlint/plugins'
import type { NodeOfType } from '../ast/types'
import { findReference } from '../scope'

/**
 * The ES module import associated with a resolved identifier reference.
 */
export interface ImportBinding {
  /**
   * The module specifier written in the import declaration.
   */
  source: string

  /**
   * The name exported by the module, `"default"` for a default import,
   * or `null` for a namespace import.
   */
  importedName: string | null

  /**
   * The name bound in the importing file, including any local alias.
   */
  localName: string

  /**
   * Whether the declaration or specifier uses a TypeScript type-only import.
   */
  typeOnly: boolean

  /**
   * The AST node for the import specifier that declares the binding.
   */
  specifier: ESTree.ImportDeclarationSpecifier
}

/**
 * Resolves an identifier reference to its direct ES module import.
 * Bindings with multiple definitions are treated as ambiguous.
 *
 * @param sourceCode - The current file's Oxlint source code with scope access.
 * @param identifier - The identifier reference to resolve.
 * @returns The import binding, or `undefined` if the reference has no
 *   unambiguous direct ES module import.
 *
 * @example
 * ```typescript
 * import { getImportBinding } from 'oxlint-plugin-kit'
 *
 * // Inside an Identifier visitor for read in read(), after declaring
 * // import { readFile as read } from 'node:fs'.
 * const binding = getImportBinding(context.sourceCode, node)
 * binding?.importedName // 'readFile'
 * binding?.localName // 'read'
 * ```
 */
export function getImportBinding(
  sourceCode: Pick<SourceCode, 'getScope'>,
  identifier: NodeOfType<'Identifier'>,
): ImportBinding | undefined {
  return getVariableImportBinding(
    findReference(sourceCode, identifier)?.resolved,
  )
}

/**
 * Reads the ES module import that declares the resolved variable.
 *
 * @param variable - The binding resolved by Oxlint's scope manager.
 * @returns The import binding, or `undefined` when there is no single ESM import definition.
 *
 * @example
 * ```typescript
 * import { findReference } from 'oxlint-plugin-kit'
 * import { getVariableImportBinding } from './bindings'
 *
 * // Inside an Identifier visitor for read in read(), after
 * // import { readFile as read } from 'node:fs'.
 * const variable = findReference(context.sourceCode, node)?.resolved
 * getVariableImportBinding(variable)?.source // 'node:fs'
 * ```
 */
export function getVariableImportBinding(
  variable: Variable | null | undefined,
): ImportBinding | undefined {
  if (variable?.defs.length !== 1) {
    return undefined
  }

  const definition = variable.defs[0]

  if (
    definition?.type !== 'ImportBinding' ||
    definition.parent?.type !== 'ImportDeclaration'
  ) {
    return undefined
  }

  const { node: specifier, parent: declaration } = definition

  if (specifier.type === 'ImportSpecifier') {
    const { imported } = specifier

    return {
      source: declaration.source.value,
      importedName:
        imported.type === 'Identifier' ? imported.name : imported.value,
      localName: specifier.local.name,
      typeOnly:
        declaration.importKind === 'type' || specifier.importKind === 'type',
      specifier,
    }
  }

  if (
    specifier.type === 'ImportDefaultSpecifier' ||
    specifier.type === 'ImportNamespaceSpecifier'
  ) {
    return {
      source: declaration.source.value,
      importedName:
        specifier.type === 'ImportDefaultSpecifier' ? 'default' : null,
      localName: specifier.local.name,
      typeOnly: declaration.importKind === 'type',
      specifier,
    }
  }

  return undefined
}

/**
 * Gets the references resolved to an ES module import specifier in this file.
 * Bindings with multiple definitions are treated as ambiguous.
 *
 * @param sourceCode - The current file's Oxlint source code with declaration access.
 * @param specifier - The import specifier that declares the local binding.
 * @returns The binding's references, or an empty array for unused or ambiguous imports.
 *
 * @example
 * ```typescript
 * import { getImportReferences } from 'oxlint-plugin-kit'
 *
 * // Inside an ImportSpecifier visitor for import { readFile as read } from 'node:fs',
 * // where the only use of read is read().
 * const references = getImportReferences(context.sourceCode, node)
 * references.filter(reference => reference.isRead()).length // 1
 * ```
 */
export function getImportReferences(
  sourceCode: Pick<SourceCode, 'getDeclaredVariables'>,
  specifier: ESTree.ImportDeclarationSpecifier,
): readonly Reference[] {
  const variable = sourceCode
    .getDeclaredVariables(specifier)
    .find(
      candidate =>
        candidate.defs.length === 1 && candidate.defs[0]?.node === specifier,
    )

  return variable?.references ?? []
}
