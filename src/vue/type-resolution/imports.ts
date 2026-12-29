import { readFileSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, resolve } from 'node:path'
import type { ESTree } from '@oxlint/plugins'
import {
  MAX_EVALUATION_DEPTH,
  MAX_SCOPED_STEPS,
} from '../../analysis/evaluate/limits'
import { getVariableImportBinding } from '../../analysis/imports/bindings'
import { findReference } from '../../analysis/scope'
import type { VueSourceCode, VueTypeOptions } from '../types'

/**
 * The declarations and import/export bindings of one parsed TypeScript module.
 */
interface TypeModule {
  /**
   * Resolved path used to identify this module in the lookup cache.
   */
  filename: string

  /**
   * Top-level statements searched for declarations, imports and re-exports.
   */
  body: ESTree.Program['body']
}

/**
 * Convert an identifier or a quoted module export to its public spelling.
 * @param node - Imported or exported name.
 * @returns The identifier spelling or unquoted string value.
 */
function getModuleExportName(node: ESTree.ModuleExportName) {
  return node.type === 'Identifier' ? node.name : node.value
}

/**
 * Only resolve relative TypeScript files by default.
 * @param specifier - Module path as written in the import.
 * @param importer - File containing the import.
 * @returns The first matching TypeScript file or directory index, or `undefined` if none matches.
 */
function resolveRelativeModule(specifier: string, importer: string) {
  if (!/^\.\.?\//u.test(specifier)) {
    return undefined
  }

  const base = resolve(dirname(importer), specifier).replace(
    /\.([cm]?)js$/u,
    '.$1ts',
  )
  const extensions = ['.ts', '.tsx', '.d.ts', '.mts', '.cts']
  const candidates = extensions.some(ext => base.endsWith(ext))
    ? [base]
    : [
        ...extensions.map(ext => base + ext),
        ...extensions.map(ext => base + '/index' + ext),
      ]

  return candidates.find(file =>
    statSync(file, { throwIfNoEntry: false })?.isFile(),
  )
}

/**
 * Keep the parser lazy so local type analysis does not load native bindings.
 * @param filename - TypeScript file to read.
 * @param owners - Registry associating each parsed node with its module.
 * @returns The parsed module, or `undefined` if the parser reports syntax errors.
 */
function parseModule(
  filename: string,
  owners: WeakMap<ESTree.Node, TypeModule>,
) {
  const { parseSync, visitorKeys } = createRequire(import.meta.url)(
    'oxc-parser',
  ) as typeof import('oxc-parser')
  const parsed = parseSync(filename, readFileSync(filename, 'utf8'), {
    astType: 'ts',
    range: true,
  })

  if (parsed.errors.length) {
    return undefined
  }

  // Oxc emits the same TS ESTree nodes without Oxlint's parent links.
  const program = parsed.program as unknown as ESTree.Program
  const file = { filename, body: program.body }
  const stack: ESTree.Node[] = [program]

  while (stack.length) {
    const parent = stack.pop()!

    owners.set(parent, file)

    for (const key of visitorKeys[parent.type] ?? []) {
      const value = Reflect.get(parent, key)

      for (const child of Array.isArray(value) ? value : [value]) {
        if (child) {
          Object.defineProperty(child, 'parent', { value: parent })
          stack.push(child)
        }
      }
    }
  }

  return file
}

/**
 * Resolve local bindings with Oxlint and imported declarations with a per-query module cache.
 * @param source - Scope access for resolving bindings in the current script.
 * @param options - Module resolution settings. Omit to analyze local types only.
 * @returns Lookup functions for bindings, module exports and the files that own external nodes.
 */
export function createTypeLookup(
  source: VueSourceCode,
  options?: VueTypeOptions,
) {
  const owners = new WeakMap<ESTree.Node, TypeModule>()
  const files = new Map<string, TypeModule | undefined>()
  const active = new Set<string>()
  let remaining = MAX_SCOPED_STEPS

  /**
   * Follows named and star re-exports. Ambiguous star exports yield no declarations.
   */
  function resolveExternalType(
    specifier: string,
    name: string,
    importer = options?.filename,
  ): ESTree.Node[] {
    if (
      !options
      || !importer
      || remaining-- <= 0
      || active.size >= MAX_EVALUATION_DEPTH
    ) {
      return []
    }

    const resolver = options.resolveModule ?? resolveRelativeModule
    let filename: string | undefined

    try {
      filename = resolver(specifier, importer)

      if (!filename) {
        return []
      }

      if (!files.has(filename)) {
        files.set(filename, parseModule(filename, owners))
      }
    } catch {
      return []
    }

    const file = files.get(filename)
    const key = JSON.stringify([filename, name])

    if (!file || active.has(key)) {
      return []
    }

    active.add(key)

    try {
      const stars: string[] = []

      for (const item of file.body) {
        if (item.type === 'ExportDefaultDeclaration' && name === 'default') {
          const node = item.declaration

          return node.type === 'Identifier'
            ? resolveLocalType(file, node.name)
            : [node]
        }

        if (
          item.type === 'ExportAllDeclaration'
          && !item.exported
          && name !== 'default'
        ) {
          stars.push(item.source.value)
        }

        if (item.type !== 'ExportNamedDeclaration') {
          continue
        }

        const node = item.declaration

        if (
          (node?.type === 'TSInterfaceDeclaration'
            || node?.type === 'TSTypeAliasDeclaration')
          && node.id.name === name
        ) {
          return resolveLocalType(file, name)
        }

        for (const entry of item.specifiers) {
          if (getModuleExportName(entry.exported) === name) {
            const original = getModuleExportName(entry.local)

            return item.source
              ? resolveExternalType(item.source.value, original, filename)
              : resolveLocalType(file, original)
          }
        }
      }

      const matches = stars
        .map(path => resolveExternalType(path, name, filename))
        .filter(nodes => nodes.length)

      return matches.length === 1 ? matches[0]! : []
    } finally {
      active.delete(key)
    }
  }

  /**
   * Collects declarations with the same name and follows imports in the owning module.
   */
  function resolveLocalType(
    file: TypeModule,
    name: string,
    member?: string,
  ): ESTree.Node[] {
    const nodes: ESTree.Node[] = []

    for (const item of file.body) {
      if (item.type === 'ImportDeclaration') {
        for (const entry of item.specifiers) {
          if (entry.local.name === name) {
            const imported =
              entry.type === 'ImportSpecifier'
                ? getModuleExportName(entry.imported)
                : entry.type === 'ImportDefaultSpecifier'
                  ? 'default'
                  : member

            return imported
              ? resolveExternalType(item.source.value, imported, file.filename)
              : []
          }
        }
      }

      const node =
        item.type === 'ExportNamedDeclaration'
        || item.type === 'ExportDefaultDeclaration'
          ? item.declaration
          : item

      if (
        !member
        && (node?.type === 'TSInterfaceDeclaration'
          || node?.type === 'TSTypeAliasDeclaration')
        && node.id.name === name
      ) {
        nodes.push(node)
      }
    }

    return nodes
  }

  /**
   * Looks up a binding in its owning module or the linted script. An unresolved import yields an empty list.
   */
  function lookupType(id: ESTree.IdentifierReference, member?: string) {
    const file = owners.get(id)

    if (file) {
      const nodes = resolveLocalType(file, id.name, member)

      return nodes.length ? nodes : undefined
    }

    const binding = findReference(source, id)?.resolved
    const imported = getVariableImportBinding(binding)

    if (imported) {
      const name = imported.importedName ?? member

      return name && (imported.importedName === null || !member)
        ? resolveExternalType(imported.source, name)
        : []
    }

    return binding?.defs.length && !member
      ? binding.defs.map(def => def.node)
      : undefined
  }

  return {
    lookupType,
    resolveExternalType,
    /**
     * Returns the owning module's filename, or undefined for nodes in the linted script.
     */
    getFilename: (node: ESTree.Node) => owners.get(node)?.filename,
  }
}
