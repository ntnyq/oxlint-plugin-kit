export { getMemberCall } from './analysis/ast/calls'
export type { MemberCall } from './analysis/ast/calls'
export { getDecoratorName, getNodeDecorators } from './analysis/ast/decorators'
export {
  getFunctionReturnExpression,
  isImmediatelyInvoked,
  isInsideDeferredFunction,
} from './analysis/ast/functions'
export {
  findAncestor,
  getExecutionOwner,
  isNodeOfType,
  unwrapExpression,
} from './analysis/ast/nodes'
export { partitionNodes } from './analysis/ast/partition'
export type { LiteralOf, NodeOfType, NodeType } from './analysis/ast/types'
export { isWriteTarget } from './analysis/ast/write-target'
export { getNodeDependencies } from './analysis/dependencies'
export type { NodeDependenciesOptions } from './analysis/dependencies'
export { isDefinitelyNonCallable } from './analysis/evaluate/callable'
export {
  getStaticObject,
  getStaticObjectProperty,
} from './analysis/evaluate/object'
export type {
  StaticObject,
  StaticObjectProperty,
} from './analysis/evaluate/object'
export { getStaticValue } from './analysis/evaluate/static-value'
export { getStaticString } from './analysis/evaluate/string'
export type { StaticValue } from './analysis/evaluate/types'
export { getGlobalName, isGlobalIdentifier } from './analysis/globals'
export type { GlobalNameOptions } from './analysis/globals'
export {
  getImportBinding,
  getImportReferences,
} from './analysis/imports/bindings'
export type { ImportBinding } from './analysis/imports/bindings'
export {
  getImportedCallee,
  getImportedCalleePath,
  getImportedExpressionPath,
} from './analysis/imports/paths'
export type {
  ImportedCallee,
  ImportedCalleePath,
  ImportedExpressionPath,
} from './analysis/imports/paths'
export { getStaticPropertyName } from './analysis/property-name'
export { getConstInitializer, resolveExpression } from './analysis/resolve'
export {
  findReference,
  findVariable,
  getCapturedReferences,
  getReferencesInRange,
  isConstDefinition,
} from './analysis/scope'
export { hasSideEffect } from './analysis/side-effects'
export { defineTypedRule, defineTypedRuleFromSchema } from './rules/define'
export type {
  OxlintRuleOptions,
  RuleContext,
  RuleDiagnostic,
  RuleMessageIdOf,
  RuleOptionsOf,
  TypedRule,
} from './rules/types'
export { getNodeRangeWithComments } from './source-code/comment-range'
export type { NodeRangeWithCommentsOptions } from './source-code/comment-range'
export { removeImportSpecifier } from './source-code/import-fixes'
export type { RemoveImportSpecifierOptions } from './source-code/import-fixes'
export { getDeclarationJsdoc } from './source-code/jsdoc'
export {
  removeCommaSeparatedItem,
  removeSeparatedItem,
} from './source-code/list-fixes'
export { mergeFixes } from './source-code/merge-fixes'
export {
  getFunctionHeadLocation,
  getLinesBetween,
  getLintDirectives,
  getParenthesizedRange,
  isNodeOnSingleLine,
  isRuleDisabledAt,
} from './source-code/queries'
export type { LintDirective } from './source-code/queries'
export { createSharedFix } from './source-code/shared-fix'
export { isComment, isPunctuator } from './source-code/tokens'
