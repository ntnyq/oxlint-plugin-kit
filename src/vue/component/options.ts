import type { ESTree } from '@oxlint/plugins'
import { unwrapExpression } from '../../analysis/ast/nodes'
import { isVueApiCall } from '../api/calls'
import { isVueCompilerMacro } from '../macros/compiler'
import type { VueSourceCode } from '../types'

/**
 * Finds inline options in a default export, `defineComponent` or `defineOptions`.
 * Visiting both an export and its call can yield the same object node.
 * @param sourceCode - Oxlint source code used to resolve bindings in the current script.
 * @param node - Default export or call to inspect.
 * @returns The inline object, or `undefined` if absent or referenced by name.
 *
 * @example
 * ```typescript
 * import { getVueComponentOptions } from 'oxlint-plugin-kit/vue'
 *
 * // For export default defineComponent(setup, { name: 'Card' }).
 * getVueComponentOptions(context.sourceCode, node)?.type // 'ObjectExpression'
 * ```
 */
export function getVueComponentOptions(
  sourceCode: VueSourceCode,
  node: ESTree.ExportDefaultDeclaration | ESTree.CallExpression,
): ESTree.ObjectExpression | undefined {
  const expression =
    node.type === 'ExportDefaultDeclaration'
      ? unwrapExpression(node.declaration)
      : node

  if (expression.type === 'ObjectExpression') {
    return expression
  }

  if (expression.type !== 'CallExpression') {
    return undefined
  }

  const component = isVueApiCall(sourceCode, expression, 'defineComponent')

  if (
    !component
    && !isVueCompilerMacro(sourceCode, expression, 'defineOptions')
  ) {
    return undefined
  }

  const [first, second] = expression.arguments
  const argument = first && unwrapExpression(first)

  if (argument?.type === 'ObjectExpression') {
    return argument
  }

  // The defineComponent(setup, options) overload accepts an inline or referenced setup function.
  if (
    component
    && second
    && (argument?.type === 'ArrowFunctionExpression'
      || argument?.type === 'FunctionExpression'
      || argument?.type === 'Identifier'
      || argument?.type === 'MemberExpression')
  ) {
    const options = unwrapExpression(second)

    return options.type === 'ObjectExpression' ? options : undefined
  }

  return undefined
}
