import type { ESTree, SourceCode } from '@oxlint/plugins'
import { unwrapExpression } from '../ast/nodes'
import type { NodeOfType } from '../ast/types'
import { getStaticPropertyName } from '../property-name'
import { findReference, getEarlierConstDefinition } from '../scope'
import { getImportBinding, getVariableImportBinding } from './bindings'
import type { ImportBinding } from './bindings'

/**
 * Checks whether an import binding can provide a runtime exported value.
 *
 * @param binding - The identifier's resolved import binding, when available.
 * @returns Whether the binding exists and is neither type-only nor source-phase.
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
 * Resolves a call or constructor to a direct ESM value import, including
 * namespace members whose names can be evaluated without scope information.
 * Source-phase imports represent module sources, so they do not resolve to
 * exported values.
 *
 * @param sourceCode - The current file's Oxlint source code with scope access.
 * @param node - The call or constructor to resolve.
 * @returns The imported target, or `undefined` when it cannot be resolved.
 *
 * @example
 * ```typescript
 * import { getImportedCallee } from 'oxlint-plugin-kit'
 *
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
 *
 * @param sourceCode - Scope access for resolving computed property names.
 * @param definition - The const declarator containing the binding.
 * @param name - The bound identifier at the innermost end of the pattern.
 * @param path - The reverse path to append to as each property is resolved.
 * @returns Whether the binding can be traced through static object properties.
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
 * to its value import in the current file. Destructuring supports nested
 * object properties with static keys but excludes defaults and rest bindings.
 *
 * @param sourceCode - The current file's Oxlint source code with scope access.
 * @param node - The expression to resolve.
 * @returns The module specifier and member path. The path is empty for the
 *   imported namespace itself. Returns `undefined` when no value import can
 *   be traced statically.
 *
 * @example
 * ```typescript
 * import { getImportedExpressionPath } from 'oxlint-plugin-kit'
 *
 * // Inside a VariableDeclarator visitor for const io = fs.
 * // The file imports fs with import * as fs from 'node:fs'.
 * if (node.init) {
 *   getImportedExpressionPath(context.sourceCode, node.init)
 *   // { source: 'node:fs', path: [] }
 * }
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
 * @returns The module specifier and nonempty member path, or `undefined` if
 *   the callee cannot be traced or resolves to the namespace object itself.
 *
 * @example
 * ```typescript
 * import { getImportedCalleePath } from 'oxlint-plugin-kit'
 *
 * // Inside a CallExpression visitor for fs.promises.readFile().
 * // The file imports fs with import * as fs from 'node:fs'.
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
