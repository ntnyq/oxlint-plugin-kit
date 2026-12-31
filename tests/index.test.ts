import { expect, expectTypeOf, it } from 'vitest'
import * as api from '../src'
import { getMemberCall } from '../src/analysis/ast/calls'
import type { MemberCall } from '../src/analysis/ast/calls'
import {
  getDecoratorName,
  getNodeDecorators,
} from '../src/analysis/ast/decorators'
import {
  getFunctionReturnExpression,
  isImmediatelyInvoked,
  isInsideDeferredFunction,
} from '../src/analysis/ast/functions'
import {
  findAncestor,
  getExecutionOwner,
  isNodeOfType,
  unwrapExpression,
} from '../src/analysis/ast/nodes'
import { partitionNodes } from '../src/analysis/ast/partition'
import type * as ast from '../src/analysis/ast/types'
import { isWriteTarget } from '../src/analysis/ast/write-target'
import { getNodeDependencies } from '../src/analysis/dependencies'
import type { NodeDependenciesOptions } from '../src/analysis/dependencies'
import { isDefinitelyNonCallable } from '../src/analysis/evaluate/callable'
import {
  getStaticObject,
  getStaticObjectProperty,
} from '../src/analysis/evaluate/object'
import type {
  StaticObject,
  StaticObjectProperty,
} from '../src/analysis/evaluate/object'
import { getStaticValue } from '../src/analysis/evaluate/static-value'
import { getStaticString } from '../src/analysis/evaluate/string'
import type { StaticValue } from '../src/analysis/evaluate/types'
import { getGlobalName, isGlobalIdentifier } from '../src/analysis/globals'
import type { GlobalNameOptions } from '../src/analysis/globals'
import {
  getImportBinding,
  getImportReferences,
} from '../src/analysis/imports/bindings'
import type { ImportBinding } from '../src/analysis/imports/bindings'
import * as importPaths from '../src/analysis/imports/paths'
import { getStaticPropertyName } from '../src/analysis/property-name'
import { getConstInitializer, resolveExpression } from '../src/analysis/resolve'
import {
  findReference,
  findVariable,
  getCapturedReferences,
  getReferencesInRange,
  isConstDefinition,
} from '../src/analysis/scope'
import { hasSideEffect } from '../src/analysis/side-effects'
import { defineTypedRule, defineTypedRuleFromSchema } from '../src/rules/define'
import type * as rule from '../src/rules/types'
import { getNodeRangeWithComments } from '../src/source-code/comment-range'
import type { NodeRangeWithCommentsOptions } from '../src/source-code/comment-range'
import { removeImportSpecifier } from '../src/source-code/import-fixes'
import type { RemoveImportSpecifierOptions } from '../src/source-code/import-fixes'
import { getDeclarationJsdoc } from '../src/source-code/jsdoc'
import {
  removeCommaSeparatedItem,
  removeSeparatedItem,
} from '../src/source-code/list-fixes'
import { mergeFixes } from '../src/source-code/merge-fixes'
import {
  getFunctionHeadLocation,
  getLinesBetween,
  getLintDirectives,
  getParenthesizedRange,
  isNodeOnSingleLine,
  isRuleDisabledAt,
} from '../src/source-code/queries'
import type { LintDirective } from '../src/source-code/queries'
import { createSharedFix } from '../src/source-code/shared-fix'
import { isComment, isPunctuator } from '../src/source-code/tokens'

it('re-exports the public runtime functions from their source modules', () => {
  expect({ ...api }).toStrictEqual({
    createSharedFix,
    defineTypedRule,
    defineTypedRuleFromSchema,
    findAncestor,
    findReference,
    findVariable,
    getCapturedReferences,
    getReferencesInRange,
    getConstInitializer,
    getDeclarationJsdoc,
    getDecoratorName,
    getExecutionOwner,
    getFunctionHeadLocation,
    getFunctionReturnExpression,
    getGlobalName,
    getImportBinding,
    getImportReferences,
    getImportedCallee: importPaths.getImportedCallee,
    getImportedCalleePath: importPaths.getImportedCalleePath,
    getImportedExpressionPath: importPaths.getImportedExpressionPath,
    getLinesBetween,
    getLintDirectives,
    getMemberCall,
    getNodeDecorators,
    getNodeDependencies,
    getNodeRangeWithComments,
    getParenthesizedRange,
    isNodeOnSingleLine,
    isRuleDisabledAt,
    getStaticObject,
    getStaticObjectProperty,
    getStaticPropertyName,
    getStaticString,
    getStaticValue,
    hasSideEffect,
    isComment,
    isConstDefinition,
    isDefinitelyNonCallable,
    isGlobalIdentifier,
    isImmediatelyInvoked,
    isInsideDeferredFunction,
    isNodeOfType,
    isPunctuator,
    isWriteTarget,
    mergeFixes,
    partitionNodes,
    removeCommaSeparatedItem,
    removeImportSpecifier,
    removeSeparatedItem,
    resolveExpression,
    unwrapExpression,
  })
})

it('re-exports the public analysis types', () => {
  expectTypeOf<api.NodeDependenciesOptions>().toEqualTypeOf<NodeDependenciesOptions>()
  expectTypeOf<api.MemberCall>().toEqualTypeOf<MemberCall>()
  expectTypeOf<api.NodeType>().toEqualTypeOf<ast.NodeType>()
  expectTypeOf<api.NodeOfType<'Identifier'>>().toEqualTypeOf<
    ast.NodeOfType<'Identifier'>
  >()
  expectTypeOf<api.LiteralOf<string>>().toEqualTypeOf<ast.LiteralOf<string>>()
  expectTypeOf<api.ImportBinding>().toEqualTypeOf<ImportBinding>()
  expectTypeOf<api.ImportedCallee>().toEqualTypeOf<importPaths.ImportedCallee>()
  expectTypeOf<api.ImportedCalleePath>().toEqualTypeOf<importPaths.ImportedCalleePath>()
  expectTypeOf<api.ImportedExpressionPath>().toEqualTypeOf<importPaths.ImportedExpressionPath>()
  expectTypeOf<api.GlobalNameOptions>().toEqualTypeOf<GlobalNameOptions>()
  expectTypeOf<api.StaticObject>().toEqualTypeOf<StaticObject>()
  expectTypeOf<api.StaticObjectProperty>().toEqualTypeOf<StaticObjectProperty>()
  expectTypeOf<api.StaticValue>().toEqualTypeOf<StaticValue>()
})

it('re-exports the public rule types', () => {
  type Options = readonly [boolean]
  type MessageId = 'unexpected'
  type Definition = rule.TypedRule<Options, MessageId>

  expectTypeOf<api.OxlintRuleOptions>().toEqualTypeOf<rule.OxlintRuleOptions>()
  expectTypeOf<api.TypedRule<Options, MessageId>>().toEqualTypeOf<Definition>()
  expectTypeOf<api.RuleContext<Options, MessageId>>().toEqualTypeOf<
    rule.RuleContext<Options, MessageId>
  >()
  expectTypeOf<api.RuleDiagnostic<MessageId>>().toEqualTypeOf<
    rule.RuleDiagnostic<MessageId>
  >()
  expectTypeOf<api.RuleOptionsOf<Definition>>().toEqualTypeOf<Options>()
  expectTypeOf<api.RuleMessageIdOf<Definition>>().toEqualTypeOf<MessageId>()
})

it('re-exports the public source-code types', () => {
  expectTypeOf<api.NodeRangeWithCommentsOptions>().toEqualTypeOf<NodeRangeWithCommentsOptions>()
  expectTypeOf<api.LintDirective>().toEqualTypeOf<LintDirective>()
  expectTypeOf<api.RemoveImportSpecifierOptions>().toEqualTypeOf<RemoveImportSpecifierOptions>()
})
