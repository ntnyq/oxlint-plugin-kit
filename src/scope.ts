import type {
  ESTree,
  Reference,
  Scope,
  SourceCode,
  Variable,
} from '@oxlint/plugins'
import type { NodeOfType } from './ast'
import { unwrapExpression } from './ast'
import { getStaticPropertyName } from './property'
import { findReference, getEarlierConstDefinition } from './scope-reference'

export { findReference } from './scope-reference'

/**
 * Looks up a name in the current lexical scope and its ancestors.
 *
 * @param scope - The innermost scope to search, or `null` when no scope is available.
 * @param name - The variable name to look up.
 * @returns The closest binding, or `undefined` when no scope declares the name.
 *
 * @example
 * ```ts
 * // Inside an Identifier visitor.
 * const scope = context.sourceCode.getScope(node)
 * const definitions = findVariable(scope, node.name)?.defs ?? []
 * ```
 */
export function findVariable(
  scope: Scope | null,
  name: string,
): Variable | undefined {
  for (let current = scope; current; current = current.upper) {
    const variable = current.set.get(name)
    if (variable) {
      return variable
    }
  }
  return undefined
}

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
 * ```ts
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
 */
function getVariableImportBinding(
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
 * Checks whether an import binding can provide a runtime exported value.
 */
function isValueImport(
  binding: ImportBinding | undefined,
): binding is ImportBinding {
  return (
    binding !== undefined &&
    !binding.typeOnly &&
    (binding.specifier.parent.type !== 'ImportDeclaration' ||
      binding.specifier.parent.phase !== 'source')
  )
}

/**
 * The imported value targeted by a call or constructor.
 */
export interface ImportedCallee extends Omit<
  ImportBinding,
  'importedName' | 'typeOnly'
> {
  /**
   * The export name, including the member name for a namespace import.
   */
  importedName: string
}

/**
 * Resolves a call or constructor to a direct ESM value import. It also
 * recognizes statically named members of namespace imports. Source-phase
 * imports represent module sources, so they do not resolve to exported values.
 *
 * @param sourceCode - The current file's Oxlint source code with scope access.
 * @param node - The call or constructor to resolve.
 * @returns The imported target, or `undefined` when it cannot be resolved.
 *
 * @example
 * ```ts
 * // Inside a CallExpression visitor for fs['readFile']().
 * // The file imports fs with import * as fs from 'node:fs'.
 * const target = getImportedCallee(context.sourceCode, node)
 * target?.source // 'node:fs'
 * target?.importedName // 'readFile'
 * ```
 */
export function getImportedCallee(
  sourceCode: Pick<SourceCode, 'getScope'>,
  node: ESTree.CallExpression | ESTree.NewExpression,
): ImportedCallee | undefined {
  const expression = unwrapExpression(node.callee)
  const callee =
    expression.type === 'ChainExpression'
      ? unwrapExpression(expression.expression)
      : expression
  if (callee.type !== 'Identifier' && callee.type !== 'MemberExpression') {
    return undefined
  }

  const isMember = callee.type === 'MemberExpression'
  const identifier = isMember ? unwrapExpression(callee.object) : callee
  if (identifier.type !== 'Identifier') {
    return undefined
  }

  const binding = getImportBinding(sourceCode, identifier)
  if (!isValueImport(binding) || (binding.importedName === null) !== isMember) {
    return undefined
  }

  const importedName = isMember
    ? getStaticPropertyName(callee)
    : binding.importedName
  if (importedName == null) {
    return undefined
  }

  return {
    source: binding.source,
    importedName,
    localName: binding.localName,
    specifier: binding.specifier,
  }
}

/**
 * The module specifier and static member path of an imported call target.
 */
export interface ImportedCalleePath {
  /**
   * The module specifier written in the import declaration.
   */
  source: string

  /**
   * The export name (including `default`), followed by any member names.
   */
  path: [string, ...string[]]
}

/**
 * Adds the property names between a const binding and its initializer, in reverse order.
 * Defaults, rest bindings, and array patterns cannot be traced to a static member path.
 */
function appendBindingPath(
  sourceCode: Pick<SourceCode, 'getScope'>,
  definition: NodeOfType<'VariableDeclarator'>,
  name: NodeOfType<'Identifier'>,
  path: string[],
): boolean {
  let binding: ESTree.Node = name
  while (binding !== definition.id) {
    const property: ESTree.Node = binding.parent
    if (
      property.type !== 'Property' ||
      property.value !== binding ||
      property.parent.type !== 'ObjectPattern'
    ) {
      return false
    }
    const key = getStaticPropertyName(property, sourceCode)
    if (key === undefined) {
      return false
    }
    path.push(key)
    binding = property.parent
  }
  return true
}

/**
 * The module specifier and member path of an imported expression. An empty
 * path denotes a reference to the namespace object itself.
 */
export type ImportedExpressionPath =
  | ImportedCalleePath
  | { source: string; path: [] }

/**
 * Traces a member expression or const alias, including object destructuring,
 * to its value import in the current file.
 *
 * @param sourceCode - The current file's Oxlint source code with scope access.
 * @param node - The expression to resolve.
 * @returns The module specifier and member path, or `undefined` when the
 *   target has no statically traceable value import.
 * @example
 * ```ts
 * import { getImportedExpressionPath } from 'oxlint-plugin-kit'
 *
 * // Inside a VariableDeclarator visitor for const read = fs.promises.readFile.
 * // The file imports fs with import * as fs from 'node:fs'.
 * if (node.init) getImportedExpressionPath(context.sourceCode, node.init)
 * // { source: 'node:fs', path: ['promises', 'readFile'] }
 * ```
 */
export function getImportedExpressionPath(
  sourceCode: Pick<SourceCode, 'getScope'>,
  node: ESTree.Expression,
): ImportedExpressionPath | undefined {
  const path: string[] = []
  let target = node

  while (true) {
    const expression = unwrapExpression(target)
    if (expression.type === 'ChainExpression') {
      target = expression.expression
      continue
    }
    if (expression.type === 'MemberExpression') {
      const key = getStaticPropertyName(expression, sourceCode)
      if (key === undefined) {
        return undefined
      }
      path.push(key)
      target = expression.object
      continue
    }
    if (expression.type !== 'Identifier') {
      return undefined
    }

    const variable = findReference(sourceCode, expression)?.resolved
    const binding = getVariableImportBinding(variable)
    if (binding) {
      if (!isValueImport(binding)) {
        return undefined
      }
      const exportedName = binding.importedName ?? path.pop()
      return exportedName === undefined
        ? { source: binding.source, path: [] }
        : { source: binding.source, path: [exportedName, ...path.toReversed()] }
    }

    const definition = getEarlierConstDefinition(variable, expression)
    if (
      !definition ||
      !appendBindingPath(
        sourceCode,
        definition.declarator,
        definition.name,
        path,
      )
    ) {
      return undefined
    }
    target = definition.init
  }
}

/**
 * Traces a call or constructor's callee to a statically named import path.
 *
 * @param sourceCode - The current file's Oxlint source code with scope access.
 * @param node - The call or constructor to resolve.
 * @returns The module specifier and nonempty member path when available.
 * @example
 * ```ts
 * // Inside a CallExpression visitor for fs.promises.readFile().
 * getImportedCalleePath(context.sourceCode, node)
 * // { source: 'node:fs', path: ['promises', 'readFile'] }
 * ```
 */
export function getImportedCalleePath(
  sourceCode: Pick<SourceCode, 'getScope'>,
  node: ESTree.CallExpression | ESTree.NewExpression,
): ImportedCalleePath | undefined {
  const target = getImportedExpressionPath(sourceCode, node.callee)
  if (!target) {
    return undefined
  }
  const [exportedName, ...members] = target.path
  return exportedName === undefined
    ? undefined
    : { source: target.source, path: [exportedName, ...members] }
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
 * ```ts
 * // Inside an ImportSpecifier visitor.
 * const references = getImportReferences(context.sourceCode, node)
 * const readCount = references.filter(reference => reference.isRead()).length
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
