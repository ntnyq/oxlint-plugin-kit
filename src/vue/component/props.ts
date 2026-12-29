import type { ESTree } from '@oxlint/plugins'
import {
  getStaticObject,
  getStaticObjectProperty,
} from '../../analysis/evaluate/object'
import { getStaticValue } from '../../analysis/evaluate/static-value'
import { isGlobalIdentifier } from '../../analysis/globals'
import { getStaticPropertyName } from '../../analysis/property-name'
import { resolveExpression } from '../../analysis/resolve'
import { analyzeMacro } from '../macros/compiler'
import { getStaticObjectFields } from '../object'
import { getTypeFields } from '../type-resolution/fields'
import type {
  DeclarationNode,
  VueField,
  VueSourceCode,
  VueTypeOptions,
} from '../types'
import { getComponentDeclaration, getRuntimeFields } from './fields'

/**
 * Reads required flags without guessing the value of dynamic options.
 * @param source - Scope access for resolving bindings in the current script.
 * @param field - Runtime or typed prop entry.
 * @returns Whether the prop is required, or `undefined` when its options or flag are unresolved.
 */
function isPropRequired(
  source: VueSourceCode,
  field: VueField,
): boolean | undefined {
  if (field.kind === 'type') {
    return !field.optional
  }

  if (field.kind === 'array') {
    return false
  }

  const value = resolveExpression(field.node.value, source)

  if (value.type !== 'ObjectExpression') {
    if (
      value.type === 'ArrayExpression'
      || value.type === 'Literal'
      || value.type === 'FunctionExpression'
      || value.type === 'ArrowFunctionExpression'
      || (value.type === 'Identifier'
        && [
          'String',
          'Number',
          'Boolean',
          'Array',
          'Object',
          'Date',
          'Function',
          'Symbol',
          'BigInt',
        ].includes(value.name)
        && isGlobalIdentifier(value, source, undefined, {
          allowUnresolved: true,
        }))
    ) {
      return false
    }

    return undefined
  }

  const required = getStaticObjectProperty(
    getStaticObject(value, source),
    'required',
  )

  if (required.kind !== 'known') {
    return required.kind === 'missing' ? false : undefined
  }

  const flag = getStaticValue(
    required.property.value as ESTree.Expression,
    source,
  )?.value

  return typeof flag === 'boolean' ? flag : undefined
}

/**
 * Lists explicit prop declarations with their static required flags.
 * @param sourceCode - Scope access for resolving bindings in the current script.
 * @param node - Inner `defineProps` call, component options call or default export.
 * @param options - Module resolution settings. Omit to analyze local types only.
 * @returns Prop entries, or `undefined` for a missing or unresolved declaration. Dynamic flags yield `required: undefined`.
 *
 * @example
 * ```typescript
 * import { getVueProps } from 'oxlint-plugin-kit/vue'
 *
 * // For defineProps<{ title?: string }>().
 * getVueProps(context.sourceCode, node)?.[0]?.required // false
 * ```
 */
export function getVueProps(
  sourceCode: VueSourceCode,
  node: DeclarationNode,
  options?: VueTypeOptions,
) {
  const declaration = getComponentDeclaration(sourceCode, node, 'props')

  if (!declaration) {
    return undefined
  }

  const fields = declaration.typeArgument
    ? getTypeFields(sourceCode, declaration.typeArgument, 'props', options)
    : getRuntimeFields(sourceCode, declaration.runtime)

  return fields?.map(field =>
    Object.assign(field, { required: isPropRequired(sourceCode, field) }),
  )
}

/**
 * Maps statically known prop names to their original default expressions.
 * @param sourceCode - Scope access for resolving bindings in the current script.
 * @param node - Inner `defineProps` call, component options call or default export.
 * @returns Default expressions from `withDefaults` or runtime options, or `undefined` when neither object resolves.
 *
 * @example
 * ```typescript
 * import { getVuePropDefaults } from 'oxlint-plugin-kit/vue'
 *
 * // For the inner call in withDefaults(defineProps<Props>(), { count: 0 }).
 * getVuePropDefaults(context.sourceCode, node)?.get('count')?.type // 'Literal'
 * ```
 */
export function getVuePropDefaults(
  sourceCode: VueSourceCode,
  node: DeclarationNode,
) {
  const declaration = getComponentDeclaration(sourceCode, node, 'props')

  if (!declaration) {
    return undefined
  }

  const { defaults } = declaration
  const input = defaults ?? declaration.runtime
  const fields = input && getStaticObjectFields(sourceCode, input)

  if (!fields) {
    return undefined
  }

  const result = new Map<string, ESTree.Expression>()

  for (const [name, field] of fields) {
    const value = defaults
      ? field.value
      : getStaticObjectFields(sourceCode, field.value)?.get('default')?.value

    if (value) {
      result.set(name, value)
    }
  }

  return result
}

/**
 * Reads the direct object binding of defineProps, including an enclosing withDefaults.
 * @param sourceCode - Scope access for resolving bindings in the current script.
 * @param node - The inner `defineProps` call even when wrapped in `withDefaults`.
 * @returns The pattern, direct identifier bindings and rest element, or `undefined` without an object binding.
 *
 * @example
 * ```typescript
 * import { getVuePropsDestructure } from 'oxlint-plugin-kit/vue'
 *
 * // For const { title: label, ...rest } = defineProps<Props>().
 * getVuePropsDestructure(context.sourceCode, node)?.bindings[0]?.local.name // 'label'
 * ```
 */
export function getVuePropsDestructure(
  sourceCode: VueSourceCode,
  node: ESTree.CallExpression,
) {
  const pattern = analyzeMacro(sourceCode, node, 'defineProps')?.declarator?.id

  if (pattern?.type !== 'ObjectPattern') {
    return undefined
  }

  const bindings = []
  let rest: ESTree.BindingRestElement | undefined

  for (const property of pattern.properties) {
    if (property.type === 'RestElement') {
      rest = property
      continue
    }

    const { value } = property
    const assignment = value.type === 'AssignmentPattern' ? value : undefined
    const local = assignment?.left ?? value

    if (local.type === 'Identifier') {
      bindings.push({
        name: getStaticPropertyName(property, sourceCode),
        local,
        defaultValue: assignment?.right,
        node: property,
      })
    }
  }

  return {
    pattern,
    bindings,
    rest,
  }
}
