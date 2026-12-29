import type { ESTree } from '@oxlint/plugins'
import { getStaticString } from '../../analysis/evaluate/string'
import { getStaticPropertyName } from '../../analysis/property-name'
import { resolveExpression } from '../../analysis/resolve'
import {
  getDefineEmits,
  getDefineProps,
  getDefineSlots,
} from '../macros/declarations'
import { getStaticObjectFields } from '../object'
import { getTypeFields } from '../type-resolution/fields'
import type {
  DeclarationNode,
  RuntimeField,
  VueSourceCode,
  VueTypeOptions,
} from '../types'
import { getVueComponentOptions } from './options'

/**
 * Reads a declaration from a macro or an inline component option.
 * @param source - Scope access for resolving bindings in the current script.
 * @param node - Macro call, component options call or default export.
 * @param key - Declaration to read.
 * @returns The runtime and type arguments with any macro defaults, or `undefined` if absent.
 */
export function getComponentDeclaration(
  source: VueSourceCode,
  node: DeclarationNode,
  key: 'props' | 'emits',
):
  | {
      runtime: ESTree.Expression | undefined
      typeArgument: ESTree.TSType | undefined
      defaults?: ESTree.Expression | undefined
    }
  | undefined {
  if (node.type === 'CallExpression') {
    const macro =
      key === 'props'
        ? getDefineProps(source, node)
        : getDefineEmits(source, node)

    if (macro) {
      return macro
    }
  }

  const options = getVueComponentOptions(source, node)
  const runtime =
    options && getStaticObjectFields(source, options)?.get(key)?.value

  return runtime && { runtime, typeArgument: undefined }
}

/**
 * Collects explicit entries in source order, keeping unresolved names.
 * @param source - Scope access for resolving bindings in the current script.
 * @param runtime - Runtime props or emits expression.
 * @returns Explicit array or object entries excluding holes and spreads, or `undefined` for unresolved input.
 */
export function getRuntimeFields(
  source: VueSourceCode,
  runtime: ESTree.Expression | undefined,
): RuntimeField[] | undefined {
  const result: RuntimeField[] = []
  const value = runtime && resolveExpression(runtime, source)

  if (value?.type === 'ArrayExpression') {
    for (const node of value.elements) {
      if (node && node.type !== 'SpreadElement') {
        result.push({
          kind: 'array',
          node,
          key: node,
          name: getStaticString(node, source),
        })
      }
    }
  } else if (value?.type === 'ObjectExpression') {
    for (const node of value.properties) {
      if (node.type === 'Property') {
        result.push({
          kind: 'object',
          node,
          key: node.key,
          name: getStaticPropertyName(node, source),
        })
      }
    }
  } else {
    return undefined
  }

  return result
}

/**
 * Reads runtime events, tuple-style type members and literal event signatures.
 * @param sourceCode - Scope access for resolving bindings in the current script.
 * @param node - `defineEmits` call, component options call or default export.
 * @param options - Module resolution settings. Omit to analyze local types only.
 * @returns Event entries, or `undefined` for a missing or unresolved declaration.
 *
 * @example
 * ```typescript
 * import { getVueEmits } from 'oxlint-plugin-kit/vue'
 *
 * // For const emit = defineEmits(['save']).
 * getVueEmits(context.sourceCode, node)?.[0]?.name // 'save'
 * ```
 */
export function getVueEmits(
  sourceCode: VueSourceCode,
  node: DeclarationNode,
  options?: VueTypeOptions,
) {
  const declaration = getComponentDeclaration(sourceCode, node, 'emits')

  if (!declaration) {
    return undefined
  }

  return declaration.typeArgument
    ? getTypeFields(sourceCode, declaration.typeArgument, 'emits', options)
    : getRuntimeFields(sourceCode, declaration.runtime)
}

/**
 * Lists named slot properties and methods from a defineSlots type argument.
 * @param sourceCode - Scope access for resolving bindings in the current script.
 * @param node - Candidate `defineSlots` call.
 * @param options - Module resolution settings. Omit to analyze local types only.
 * @returns Slot members excluding call signatures, or `undefined` for a missing or unresolved type.
 *
 * @example
 * ```typescript
 * import { getVueSlots } from 'oxlint-plugin-kit/vue'
 *
 * // For defineSlots<{ header?(): unknown }>().
 * getVueSlots(context.sourceCode, node)?.[0]?.optional // true
 * ```
 */
export function getVueSlots(
  sourceCode: VueSourceCode,
  node: ESTree.CallExpression,
  options?: VueTypeOptions,
) {
  const type = getDefineSlots(sourceCode, node)?.typeArgument

  return type && getTypeFields(sourceCode, type, 'slots', options)
}
