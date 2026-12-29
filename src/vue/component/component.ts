import type { ESTree } from '@oxlint/plugins'
import { unwrapExpression } from '../../analysis/ast/nodes'
import { getStaticString } from '../../analysis/evaluate/string'
import { resolveExpression } from '../../analysis/resolve'
import { findReference } from '../../analysis/scope'
import { isVueApiCall } from '../api/calls'
import { getStaticObjectFields } from '../object'
import type { DeclarationNode, VueSourceCode } from '../types'
import { getVueComponentOptions } from './options'

/**
 * Looks up the last statically known value of an inline component option.
 * @param source - Scope access for resolving bindings in the current script.
 * @param node - Default export or component options call to inspect.
 * @param key - Option name to look up.
 * @returns The original value expression, or `undefined` for a missing or uncertain option.
 */
function getComponentOptionValue(
  source: VueSourceCode,
  node: DeclarationNode,
  key: string,
) {
  const options = getVueComponentOptions(source, node)

  return options && getStaticObjectFields(source, options)?.get(key)?.value
}

/**
 * Returns the explicit static component name without inferring one from the filename.
 * @param sourceCode - Scope access for resolving bindings in the current script.
 * @param node - Default export or component options call to inspect.
 * @returns The explicit name, or `undefined` if absent or dynamic.
 *
 * @example
 * ```typescript
 * import { getVueComponentName } from 'oxlint-plugin-kit/vue'
 *
 * // For export default { name: 'Card' }.
 * getVueComponentName(context.sourceCode, node) // 'Card'
 * ```
 */
export function getVueComponentName(
  sourceCode: VueSourceCode,
  node: DeclarationNode,
) {
  const name = getComponentOptionValue(sourceCode, node, 'name')

  return name && getStaticString(name, sourceCode)
}

/**
 * Maps local component names to their original registration properties.
 * @param sourceCode - Scope access for resolving bindings in the current script.
 * @param node - Default export or component options call to inspect.
 * @returns Original properties by local name, or `undefined` if `components` is absent or unresolved.
 *
 * @example
 * ```typescript
 * import { getVueRegisteredComponents } from 'oxlint-plugin-kit/vue'
 *
 * // For export default { components: { Card } }.
 * getVueRegisteredComponents(context.sourceCode, node)?.get('Card')?.value.type // 'Identifier'
 * ```
 */
export function getVueRegisteredComponents(
  sourceCode: VueSourceCode,
  node: DeclarationNode,
) {
  const components = getComponentOptionValue(sourceCode, node, 'components')

  return components && getStaticObjectFields(sourceCode, components)
}

/**
 * Maps local directive names to their original registration properties.
 * @param sourceCode - Scope access for resolving bindings in the current script.
 * @param node - Default export or component options call to inspect.
 * @returns Original properties by local name, or `undefined` if `directives` is absent or unresolved.
 *
 * @example
 * ```typescript
 * import { getVueRegisteredDirectives } from 'oxlint-plugin-kit/vue'
 *
 * // For export default { directives: { focus: vFocus } }.
 * getVueRegisteredDirectives(context.sourceCode, node)?.get('focus')?.value.type // 'Identifier'
 * ```
 */
export function getVueRegisteredDirectives(
  sourceCode: VueSourceCode,
  node: DeclarationNode,
) {
  const directives = getComponentOptionValue(sourceCode, node, 'directives')

  return directives && getStaticObjectFields(sourceCode, directives)
}

/**
 * Resolves an inline setup function, a const alias or an unwritten local function declaration.
 * @param source - Scope access for resolving bindings in the current script.
 * @param expression - Setup option or first argument of `defineComponent`.
 * @returns The local function node, or `undefined` if the binding cannot be resolved safely.
 */
function resolveSetupFunction(
  source: VueSourceCode,
  expression: ESTree.Expression,
) {
  const value = resolveExpression(expression, source)

  if (
    value.type === 'FunctionExpression'
    || value.type === 'ArrowFunctionExpression'
  ) {
    return value
  }

  if (value.type === 'Identifier') {
    const variable = findReference(source, value)?.resolved
    const declaration = variable?.defs[0]?.node

    if (
      variable?.defs.length === 1
      && declaration?.type === 'FunctionDeclaration'
      && !variable.references.some(ref => ref.isWrite())
    ) {
      return declaration
    }
  }

  return undefined
}

/**
 * Finds setup in an options object or the function overload of defineComponent.
 * @param sourceCode - Scope access for resolving bindings in the current script.
 * @param node - Default export or component options call to inspect.
 * @returns The local function node, or `undefined` if setup is absent or unresolved.
 *
 * @example
 * ```typescript
 * import { getVueSetupFunction } from 'oxlint-plugin-kit/vue'
 *
 * // For export default { setup() { return {} } }.
 * getVueSetupFunction(context.sourceCode, node)?.type // 'FunctionExpression'
 * ```
 */
export function getVueSetupFunction(
  sourceCode: VueSourceCode,
  node: DeclarationNode,
) {
  const expression =
    node.type === 'ExportDefaultDeclaration'
      ? unwrapExpression(node.declaration)
      : node

  if (
    expression.type === 'CallExpression'
    && isVueApiCall(sourceCode, expression, 'defineComponent')
  ) {
    const first = expression.arguments[0]

    if (
      first
      && first.type !== 'SpreadElement'
      && unwrapExpression(first).type !== 'ObjectExpression'
    ) {
      return resolveSetupFunction(sourceCode, first)
    }
  }

  const setup = getComponentOptionValue(sourceCode, node, 'setup')

  return setup && resolveSetupFunction(sourceCode, setup)
}
