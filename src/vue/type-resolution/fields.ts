import type { ESTree } from '@oxlint/plugins'
import {
  MAX_EVALUATION_DEPTH,
  MAX_SCOPED_STEPS,
} from '../../analysis/evaluate/limits'
import { getStaticString } from '../../analysis/evaluate/string'
import type { VueSourceCode, VueTypeOptions } from '../types'
import { isTypeAssignable } from './conditions'
import { createTypeLookup } from './imports'
import { applyUtilityType, combineShapes, mergeEntries } from './shape'
import type { Entry, Shape, SignatureEvent, TypeField } from './shape'

/**
 * Arguments are evaluated in their caller's scope, defaults in the declaration's scope.
 */
type Bindings = Map<string, Shape>

/**
 * Collects properties and methods from props and slots types.
 * @param source - Scope access for resolving bindings in the current script.
 * @param root - First type argument of the macro.
 * @param mode - Macro declaration kind controlling how call signatures are handled.
 * @param options - Module resolution settings. Omit to analyze local types only.
 * @returns Resolved entries, an empty array for an empty declaration, or `undefined` if unresolved.
 */
export function getTypeFields(
  source: VueSourceCode,
  root: ESTree.TSType,
  mode: 'props' | 'slots',
  options?: VueTypeOptions,
): TypeField[] | undefined

/**
 * Includes literal event names from the first parameter of emit signatures.
 * @param source - Scope access for resolving bindings in the current script.
 * @param root - First type argument of the macro.
 * @param mode - Macro declaration kind controlling how call signatures are handled.
 * @param options - Module resolution settings. Omit to analyze local types only.
 * @returns Resolved entries, an empty array for an empty declaration, or `undefined` if unresolved.
 */
export function getTypeFields(
  source: VueSourceCode,
  root: ESTree.TSType,
  mode: 'emits',
  options?: VueTypeOptions,
): (TypeField | SignatureEvent)[] | undefined

/**
 * Resolves macro types and evaluates member values lazily for indexed access and conditional types.
 * @param source - Scope access for resolving bindings in the current script.
 * @param root - First type argument of the macro.
 * @param mode - Macro declaration kind controlling how call signatures are handled.
 * @param options - Module resolution settings. Omit to analyze local types only.
 * @returns Resolved entries, an empty array for an empty declaration, or `undefined` if unresolved.
 */
export function getTypeFields(
  source: VueSourceCode,
  root: ESTree.TSType,
  mode: 'props' | 'slots' | 'emits',
  options?: VueTypeOptions,
) {
  const modules = createTypeLookup(source, options)
  const active = new Set<ESTree.Node>()
  let remaining = MAX_SCOPED_STEPS

  /**
   * Extracts literal event names from the first parameter of an emit signature.
   */
  function getSignatureEvents(
    node: SignatureEvent['node'],
    env: Bindings,
    depth: number,
  ): Entry[] {
    const first = node.params[0]

    if (
      mode !== 'emits'
      || first?.type !== 'Identifier'
      || !first.typeAnnotation
    ) {
      return []
    }

    const { keys } = visit(first.typeAnnotation.typeAnnotation, env, depth + 1)
    const entries: Entry[] = []

    for (const { name, literal } of keys ?? []) {
      if (literal) {
        entries.push({
          field: {
            kind: 'type',
            node,
            name,
            key: literal,
            filename: modules.getFilename(literal),
          },
        })
      }
    }

    return entries
  }

  /**
   * Collects named members and emit signatures while deferring member value resolution.
   */
  function resolveTypeMembers(
    nodes: ESTree.TSSignature[],
    env: Bindings,
    depth: number,
  ): Shape {
    const entries: Entry[] = []

    for (const node of nodes) {
      if (node.type === 'TSCallSignatureDeclaration') {
        entries.push(...getSignatureEvents(node, env, depth))
      } else if (
        node.type === 'TSPropertySignature'
        || node.type === 'TSMethodSignature'
      ) {
        const { key } = node
        const name =
          !node.computed && key.type === 'Identifier'
            ? key.name
            : key.type === 'PrivateIdentifier'
              ? undefined
              : getStaticString(
                  key,
                  modules.getFilename(key) ? undefined : source,
                )
        const type =
          node.type === 'TSPropertySignature'
          && node.typeAnnotation?.typeAnnotation

        entries.push({
          field: {
            kind: 'type',
            node,
            key,
            name,
            optional: node.optional,
            filename: modules.getFilename(node),
          },
          read: type ? level => visit(type, env, level + 1) : undefined,
        })
      }
    }

    return {
      entries: mergeEntries([{ entries }], false),
    }
  }

  /**
   * Resolves referenced declarations with their type arguments and inherited members.
   */
  function resolveTypeReference(
    node:
      | ESTree.TSTypeReference
      | ESTree.TSInterfaceHeritage
      | ESTree.TSImportType,
    env: Bindings,
    depth: number,
  ): Shape {
    const args = node.typeArguments?.params ?? []
    const [input, filter] = args
    let declarations: ESTree.Node[] | undefined

    if (node.type === 'TSImportType') {
      if (node.qualifier?.type !== 'Identifier') {
        return {}
      }

      declarations = modules.resolveExternalType(
        node.source.value,
        node.qualifier.name,
        modules.getFilename(node),
      )
    } else {
      const id =
        node.type === 'TSTypeReference' ? node.typeName : node.expression

      if (id.type === 'Identifier') {
        const argument = env.get(id.name)

        if (argument) {
          return argument
        }

        declarations = modules.lookupType(id)

        if (
          !declarations
          && input
          && ['Capitalize', 'Uncapitalize', 'Uppercase', 'Lowercase'].includes(
            id.name,
          )
        ) {
          const { keys, incomplete } = visit(input, env, depth + 1)

          if (!keys || incomplete) {
            return {}
          }

          return {
            keys: keys.map(({ name }) => {
              const prefix = id.name.endsWith('case') ? name : name.slice(0, 1)
              const text =
                id.name === 'Capitalize' || id.name === 'Uppercase'
                  ? prefix.toUpperCase()
                  : prefix.toLowerCase()

              return {
                name: text + name.slice(prefix.length),
              }
            }),
          }
        }

        if (
          !declarations
          && input
          && ['Partial', 'Required', 'Pick', 'Omit'].includes(id.name)
        ) {
          return applyUtilityType(
            id.name,
            visit(input, env, depth + 1),
            filter && visit(filter, env, depth + 1),
          )
        }
      } else if (
        id.type === 'TSQualifiedName'
        && id.left.type === 'Identifier'
      ) {
        declarations = modules.lookupType(id.left, id.right.name)
      } else if (
        id.type === 'MemberExpression'
        && !id.computed
        && id.object.type === 'Identifier'
        && id.property.type === 'Identifier'
      ) {
        declarations = modules.lookupType(id.object, id.property.name)
      }
    }

    const parts: Shape[] = []

    for (const declaration of declarations ?? []) {
      if (
        declaration.type !== 'TSTypeAliasDeclaration'
        && declaration.type !== 'TSInterfaceDeclaration'
      ) {
        continue
      }

      if (active.has(declaration)) {
        continue
      }

      // Resolve explicit arguments in the caller before entering nested uses of the same alias.
      const local: Bindings = new Map()
      const parameters = declaration.typeParameters?.params ?? []

      for (const [index, parameter] of parameters.entries()) {
        const argument = args[index]

        if (argument) {
          local.set(parameter.name.name, visit(argument, env, depth + 1))
        }
      }

      active.add(declaration)

      for (const parameter of parameters) {
        if (parameter.default && !local.has(parameter.name.name)) {
          local.set(
            parameter.name.name,
            visit(parameter.default, local, depth + 1),
          )
        }
      }

      if (declaration.type === 'TSTypeAliasDeclaration') {
        parts.push(visit(declaration.typeAnnotation, local, depth + 1))
      } else {
        for (const base of declaration.extends) {
          parts.push(visit(base, local, depth + 1))
        }

        parts.push(resolveTypeMembers(declaration.body.body, local, depth))
      }

      active.delete(declaration)
    }

    return combineShapes(parts, false)
  }

  /**
   * Expands a finite key set and applies key remapping and optionality modifiers.
   */
  function resolveMappedType(
    node: ESTree.TSMappedType,
    env: Bindings,
    depth: number,
  ): Shape {
    const constraint = visit(node.constraint, env, depth + 1)

    if (!constraint.keys || constraint.incomplete) {
      return {}
    }

    const entries: Entry[] = []
    const value = node.typeAnnotation

    for (const key of constraint.keys) {
      if (remaining-- <= 0) {
        return {}
      }

      const local = new Map(env)
      const input: Shape = { keys: [key] }

      local.set(node.key.name, input)
      const names = node.nameType
        ? visit(node.nameType, local, depth + 1)
        : input

      if (!names.keys || names.incomplete) {
        return {}
      }

      for (const { name } of names.keys) {
        const optional =
          node.optional === false
            ? (key.optional ?? false)
            : node.optional !== '-'

        entries.push({
          field: {
            kind: 'type',
            node,
            key: node.key,
            name,
            optional,
            filename: modules.getFilename(node),
          },
          read: value ? level => visit(value, local, level + 1) : undefined,
        })
      }
    }

    return {
      entries: mergeEntries([{ entries }], false),
    }
  }

  /**
   * Distributes a conditional over union alternatives when the checked type is a bound type parameter.
   */
  function resolveConditionalType(
    node: ESTree.TSConditionalType,
    env: Bindings,
    depth: number,
  ): Shape {
    const input = visit(node.checkType, env, depth + 1)
    const id =
      node.checkType.type === 'TSTypeReference' && node.checkType.typeName
    const parameter =
      id && id.type === 'Identifier' && env.has(id.name) ? id.name : undefined

    function select(part: Shape): Shape {
      if (parameter && part.primitive === 'never') {
        return part
      }

      if (parameter && part.alternatives) {
        return combineShapes(part.alternatives.map(select), true)
      }

      const local = parameter ? new Map(env).set(parameter, part) : env
      const target = visit(node.extendsType, local, depth + 1)
      const result = isTypeAssignable(part, target, depth)

      return result === undefined
        ? {}
        : visit(result ? node.trueType : node.falseType, local, depth + 1)
    }

    return select(input)
  }

  /**
   * Expands literal combinations only when every substitution has a finite set of known keys.
   */
  function resolveTemplateLiteralType(
    node: ESTree.TSTemplateLiteralType,
    env: Bindings,
    depth: number,
  ): Shape {
    let names = [node.quasis[0]?.value.cooked ?? '']

    for (const [index, part] of node.types.entries()) {
      const { keys, incomplete } = visit(part, env, depth + 1)

      if (
        !keys
        || incomplete
        || (remaining -= names.length * keys.length) < 0
      ) {
        return {}
      }

      const suffix = node.quasis[index + 1]?.value.cooked ?? ''

      names = names.flatMap(prefix =>
        keys.map(key => prefix + key.name + suffix),
      )
    }

    return {
      keys: names.map(name => ({
        name,
      })),
    }
  }

  function visit(
    node: ESTree.TSTupleElement | ESTree.TSInterfaceHeritage,
    env: Bindings,
    depth: number,
  ): Shape {
    if (depth > MAX_EVALUATION_DEPTH || remaining-- <= 0) {
      return {}
    }

    switch (node.type) {
      case 'TSMappedType':
        return resolveMappedType(node, env, depth)
      case 'TSConditionalType':
        return resolveConditionalType(node, env, depth)
      case 'TSTemplateLiteralType':
        return resolveTemplateLiteralType(node, env, depth)
      case 'TSParenthesizedType':
      case 'TSOptionalType':
        return visit(node.typeAnnotation, env, depth + 1)
      case 'TSNamedTupleMember':
        return visit(node.elementType, env, depth + 1)
      case 'TSImportType':
      case 'TSTypeReference':
      case 'TSInterfaceHeritage':
        return resolveTypeReference(node, env, depth)
      case 'TSUnionType':
      case 'TSIntersectionType':
        return combineShapes(
          node.types.map(part => visit(part, env, depth + 1)),
          node.type === 'TSUnionType',
        )
      case 'TSTypeLiteral':
        return resolveTypeMembers(node.members, env, depth)
      case 'TSFunctionType':
        return mode === 'emits'
          ? { entries: getSignatureEvents(node, env, depth) }
          : {}
      case 'TSNeverKeyword':
        return {
          primitive: 'never',
          keys: [],
        }
      case 'TSLiteralType': {
        const { literal } = node

        if (literal.type === 'Literal') {
          if (typeof literal.value === 'string') {
            return {
              keys: [{ name: literal.value, literal }],
            }
          }

          if (typeof literal.value === 'boolean') {
            return {
              booleanValue: literal.value,
            }
          }

          if (typeof literal.value === 'number') {
            return {
              keys: [{ name: String(literal.value), numeric: true }],
            }
          }
        }

        return {}
      }
      case 'TSTypeOperator': {
        const input = visit(node.typeAnnotation, env, depth + 1)

        if (node.operator === 'readonly') {
          return input
        }

        if (node.operator === 'keyof' && input.entries) {
          return {
            keys: input.entries.flatMap(({ field, common }) =>
              common !== false
              && 'optional' in field
              && field.name !== undefined
                ? [{ name: field.name, optional: field.optional }]
                : [],
            ),
          }
        }

        return {}
      }
      case 'TSStringKeyword':
      case 'TSBooleanKeyword':
      case 'TSNumberKeyword':
      case 'TSNullKeyword':
      case 'TSUndefinedKeyword':
      case 'TSObjectKeyword':
      case 'TSUnknownKeyword':
      case 'TSAnyKeyword':
        return {
          // Strip the TS prefix and Keyword suffix from node types such as TSStringKeyword.
          primitive: node.type.slice(2, -7).toLowerCase(),
        }
      case 'TSTupleType':
        return {
          element(index, level) {
            if (index === undefined) {
              return combineShapes(
                node.elementTypes.map(item => visit(item, env, level + 1)),
                true,
              )
            }

            const item = node.elementTypes[index]

            return item ? visit(item, env, level + 1) : {}
          },
        }
      case 'TSArrayType':
        return {
          element(_index, level) {
            return visit(node.elementType, env, level + 1)
          },
        }
      case 'TSIndexedAccessType': {
        const input = visit(node.objectType, env, depth + 1)
        const index = visit(node.indexType, env, depth + 1)

        if (index.primitive === 'number' && input.element) {
          return input.element(undefined, depth + 1)
        }

        if (!index.keys || index.incomplete) {
          return {}
        }

        const values = new Map(
          input.entries
            ?.filter(
              entry => 'optional' in entry.field && entry.common !== false,
            )
            .map(entry => [entry.field.name, entry.read]),
        )

        return combineShapes(
          index.keys.map(({ name }) => {
            if (input.element && /^(?:0|[1-9]\d*)$/u.test(name)) {
              return input.element(Number(name), depth + 1)
            }

            return values.get(name)?.(depth + 1) ?? {}
          }),
          true,
        )
      }
      default:
        return {}
    }
  }

  return visit(root, new Map(), 0).entries?.map(entry => entry.field)
}
