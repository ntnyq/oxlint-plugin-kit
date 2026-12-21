import type { ESTree, SourceCode } from '@oxlint/plugins'
import { isExpressionWrapper } from '../analysis/ast/nodes'
import { getVariableImportBinding } from '../analysis/imports/bindings'
import { findReference } from '../analysis/scope'

/**
 * Built-in Vue script setup macro names.
 */
const macros = [
  'defineProps',
  'defineEmits',
  'defineModel',
  'defineExpose',
  'defineOptions',
  'defineSlots',
  'withDefaults',
] as const

/**
 * A compiler macro recognized in Vue script setup syntax.
 */
export type VueCompilerMacro = (typeof macros)[number]

/**
 * Finds an unshadowed macro identifier without checking the enclosing statement.
 * @param sourceCode - Oxlint source code used to resolve bindings in the current script.
 * @param node - Call whose callee must be a non-optional identifier.
 * @param expected - Restrict the lookup to this macro.
 * @returns The matching name, or `undefined` for a shadowed or unsupported call.
 */
function getMacroName(
  sourceCode: Pick<SourceCode, 'getScope'>,
  node: ESTree.CallExpression,
  expected?: VueCompilerMacro,
) {
  const { callee } = node

  if (
    node.optional ||
    callee.type !== 'Identifier' ||
    (expected !== undefined && callee.name !== expected)
  ) {
    return undefined
  }

  const name = macros.find(macro => macro === callee.name)

  if (!name) {
    return undefined
  }

  const variable = findReference(sourceCode, callee)?.resolved

  if (!variable?.defs.length) {
    return name
  }

  const binding = getVariableImportBinding(variable)

  // Type-only imports leave the value namespace free. Vue also allows same-name macro imports.
  return binding?.typeOnly ||
    (binding?.source === 'vue' && binding.importedName === name)
    ? name
    : undefined
}

/**
 * Finds the expression to check for top-level placement.
 * @param node - Macro call or its enclosing `withDefaults` call.
 * @returns The outermost parenthesized or TypeScript wrapper, or the call itself.
 */
function outerExpression(node: ESTree.CallExpression): ESTree.Expression {
  let current: ESTree.Expression = node

  while (isExpressionWrapper(current.parent)) {
    current = current.parent
  }

  return current
}

/**
 * Checks the direct argument relationship without resolving either binding twice.
 * @param sourceCode - Oxlint source code used to resolve bindings in the current script.
 * @param wrapper - Candidate `withDefaults` call.
 * @param props - Already verified `defineProps` call. If omitted, the wrapper name is already verified.
 * @returns Whether the first argument is a direct `defineProps` call followed by a non-spread default argument.
 */
function isDefaultsPair(
  sourceCode: Pick<SourceCode, 'getScope'>,
  wrapper: ESTree.CallExpression,
  props?: ESTree.CallExpression,
) {
  const [first, defaults] = wrapper.arguments

  return (
    first?.type === 'CallExpression' &&
    defaults !== undefined &&
    defaults.type !== 'SpreadElement' &&
    (props
      ? first === props &&
        getMacroName(sourceCode, wrapper, 'withDefaults') !== undefined
      : getMacroName(sourceCode, first, 'defineProps') !== undefined)
  )
}

/**
 * Checks the macro binding and top-level placement together.
 * @param sourceCode - Oxlint source code used to resolve bindings in the current script.
 * @param node - Call visited in the current script.
 * @param expected - Restrict the match to this macro.
 * @returns The name and any enclosing `withDefaults` call, or `undefined` for an invalid match.
 */
export function analyzeMacro(
  sourceCode: Pick<SourceCode, 'getScope'>,
  node: ESTree.CallExpression,
  expected?: VueCompilerMacro,
) {
  const name = getMacroName(sourceCode, node, expected)

  if (!name || (name === 'withDefaults' && !isDefaultsPair(sourceCode, node))) {
    return undefined
  }

  let wrapper: ESTree.CallExpression | undefined

  if (name === 'defineProps' && node.parent.type === 'CallExpression') {
    if (!isDefaultsPair(sourceCode, node.parent, node)) {
      return undefined
    }

    wrapper = node.parent
  }

  // Only unwrap after checking the pair so an assertion around the inner call breaks the match.
  const expression = outerExpression(wrapper ?? node)
  const { parent } = expression

  // defineOptions and defineExpose must stand alone, even at the top level.
  if (
    (parent.type === 'ExpressionStatement' &&
      parent.parent.type === 'Program') ||
    (name !== 'defineOptions' &&
      name !== 'defineExpose' &&
      parent.type === 'VariableDeclarator' &&
      parent.init === expression &&
      parent.parent.type === 'VariableDeclaration' &&
      parent.parent.parent.type === 'Program')
  ) {
    return {
      name,
      wrapper,
    }
  }

  return undefined
}

/**
 * Matches unshadowed top-level macro syntax, including `defineProps` in `withDefaults`.
 * The script AST alone does not identify the enclosing script tag.
 * @param sourceCode - Oxlint source code used to resolve bindings in the current script.
 * @param node - Call to inspect.
 * @returns The macro name, or `undefined` if the binding or call position does not match.
 *
 * @example
 * ```typescript
 * import { getVueCompilerMacro } from 'oxlint-plugin-kit/vue'
 *
 * // For the inner call in withDefaults(defineProps<Props>(), { count: 0 }).
 * getVueCompilerMacro(context.sourceCode, node) // 'defineProps'
 * ```
 */
export function getVueCompilerMacro(
  sourceCode: Pick<SourceCode, 'getScope'>,
  node: ESTree.CallExpression,
): VueCompilerMacro | undefined {
  return analyzeMacro(sourceCode, node)?.name
}

/**
 * Checks for a compiler macro call in a supported top-level position.
 * @param sourceCode - Oxlint source code used to resolve bindings in the current script.
 * @param node - Call to inspect.
 * @param name - Macro name to require. Omit to match any supported macro.
 * @returns Whether the call matches the macro syntax and binding rules.
 *
 * @example
 * ```typescript
 * import { isVueCompilerMacro } from 'oxlint-plugin-kit/vue'
 *
 * // For a standalone top-level defineExpose({ reset }) statement.
 * isVueCompilerMacro(context.sourceCode, node, 'defineExpose') // true
 * ```
 */
export function isVueCompilerMacro(
  sourceCode: Pick<SourceCode, 'getScope'>,
  node: ESTree.CallExpression,
  name?: VueCompilerMacro,
): boolean {
  return analyzeMacro(sourceCode, node, name) !== undefined
}
