import type { ESTree, SourceCode } from '@oxlint/plugins'
import { unwrapExpression } from '../analysis/ast/nodes'
import { analyzeMacro, isVueCompilerMacro } from './compiler-macro'

/**
 * Reads a positional argument without expanding spreads.
 * @param node - Call containing the declaration or defaults.
 * @param index - Zero-based position in the argument list.
 * @returns The unwrapped expression, or `undefined` for a missing or spread argument.
 */
function argumentAt(
  node: ESTree.CallExpression,
  index: number,
): ESTree.Expression | undefined {
  const argument = node.arguments[index]

  return argument && argument.type !== 'SpreadElement'
    ? unwrapExpression(argument)
    : undefined
}

/**
 * Reads a `defineProps` declaration and any defaults supplied by `withDefaults`.
 * Destructuring defaults belong to the binding pattern.
 * @param sourceCode - Oxlint source code used to resolve bindings in the current script.
 * @param node - The inner `defineProps` call when visiting `withDefaults`.
 * @returns The runtime, first type argument and defaults nodes, or `undefined` for an unmatched call.
 *
 * @example
 * ```typescript
 * import { getDefineProps } from 'oxlint-plugin-kit/vue'
 *
 * // For the inner call in withDefaults(defineProps<Props>(), { count: 0 }).
 * getDefineProps(context.sourceCode, node)?.defaults?.type // 'ObjectExpression'
 * ```
 */
export function getDefineProps(
  sourceCode: Pick<SourceCode, 'getScope'>,
  node: ESTree.CallExpression,
) {
  const macro = analyzeMacro(sourceCode, node, 'defineProps')

  if (!macro) {
    return undefined
  }

  const { wrapper } = macro

  return {
    runtime: argumentAt(node, 0),
    typeArgument: node.typeArguments?.params[0],
    defaults: wrapper && argumentAt(wrapper, 1),
  }
}

/**
 * Reads the runtime declaration and first type argument of `defineEmits`.
 * @param sourceCode - Oxlint source code used to resolve bindings in the current script.
 * @param node - Call to inspect.
 * @returns The declaration nodes with absent arguments set to `undefined`, or `undefined` for an unmatched call.
 *
 * @example
 * ```typescript
 * import { getDefineEmits } from 'oxlint-plugin-kit/vue'
 *
 * // For const emit = defineEmits(['save']).
 * getDefineEmits(context.sourceCode, node)?.runtime?.type // 'ArrayExpression'
 * ```
 */
export function getDefineEmits(
  sourceCode: Pick<SourceCode, 'getScope'>,
  node: ESTree.CallExpression,
) {
  if (!isVueCompilerMacro(sourceCode, node, 'defineEmits')) {
    return undefined
  }

  return {
    runtime: argumentAt(node, 0),
    typeArgument: node.typeArguments?.params[0],
  }
}

/**
 * Reads the model name, options, value type and modifier type of `defineModel`.
 * A string literal or a template without substitutions supplies the name.
 * Otherwise the name defaults to `modelValue` and the first argument supplies options.
 * @param sourceCode - Oxlint source code used to resolve bindings in the current script.
 * @param node - Call to inspect.
 * @returns The model declaration, or `undefined` for an unmatched call or a leading spread.
 *
 * @example
 * ```typescript
 * import { getDefineModel } from 'oxlint-plugin-kit/vue'
 *
 * // For const count = defineModel<number>('count').
 * getDefineModel(context.sourceCode, node)?.name // 'count'
 * ```
 */
export function getDefineModel(
  sourceCode: Pick<SourceCode, 'getScope'>,
  node: ESTree.CallExpression,
) {
  if (
    !isVueCompilerMacro(sourceCode, node, 'defineModel') ||
    node.arguments[0]?.type === 'SpreadElement'
  ) {
    return undefined
  }

  const first = argumentAt(node, 0)
  const name =
    first?.type === 'Literal' && typeof first.value === 'string'
      ? first.value
      : first?.type === 'TemplateLiteral' && first.expressions.length === 0
        ? first.quasis[0]?.value.cooked
        : undefined

  return {
    name: name ?? 'modelValue',
    options: name == null ? first : argumentAt(node, 1),
    typeArgument: node.typeArguments?.params[0],
    modifiersType: node.typeArguments?.params[1],
  }
}
