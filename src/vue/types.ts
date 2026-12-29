import type { ESTree, SourceCode } from '@oxlint/plugins'
import type { BUILT_IN_VUE_MACROS } from './constants'
import type { TypeField } from './type-resolution/shape'

/**
 * Scope access for the current script.
 */
export type VueSourceCode = Pick<SourceCode, 'getScope'>

/**
 * A compiler macro recognized in Vue script setup syntax.
 */
export type VueCompilerMacro = (typeof BUILT_IN_VUE_MACROS)[number]

/**
 * A macro, component factory or default export.
 */
export type DeclarationNode =
  | ESTree.CallExpression
  | ESTree.ExportDefaultDeclaration

/**
 * A property in an object expression, excluding binding patterns.
 */
export type Field = Extract<
  ESTree.ObjectExpression['properties'][number],
  { type: 'Property' }
>

/**
 * A single prop or event and the original nodes for reporting.
 */
export type RuntimeField = { name: string | undefined } & (
  | { kind: 'array'; node: ESTree.Expression; key: ESTree.Expression }
  | { kind: 'object'; node: Field; key: Field['key'] }
)

/**
 * A prop or event declared at runtime or through TypeScript.
 */
export type VueField = RuntimeField | TypeField

/**
 * Pass the rule context or supply a project-specific module resolver.
 */
export interface VueTypeOptions {
  /**
   * Path of the linted script used to resolve its direct imports.
   */
  filename: string

  /**
   * Resolves direct and transitive imports in place of the built-in resolver.
   * @param specifier - Module specifier as written in the import or re-export.
   * @param importer - Path of the file containing that reference.
   * @returns An absolute filename, or `undefined` to leave the module unresolved.
   * @default Relative TypeScript files and directory indexes only.
   */
  resolveModule?: (specifier: string, importer: string) => string | undefined
}
