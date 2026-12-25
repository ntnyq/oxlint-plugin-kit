import type { ESTree, SourceCode } from '@oxlint/plugins'
import { unwrapExpression } from '../ast/nodes'
import type { NodeOfType } from '../ast/types'
import { getStaticPropertyName } from '../property-name'
import { resolveExpression } from '../resolve'
import { MAX_EVALUATION_DEPTH, MAX_SCOPED_STEPS } from './limits'

/**
 * Object literal properties that survive all subsequent writes and spreads.
 */
export interface StaticObject {
  /**
   * The original object literal after resolving any aliases.
   */
  node: ESTree.ObjectExpression

  /**
   * The last known definition of each key that later entries cannot override.
   */
  properties: ReadonlyMap<string, NodeOfType<'Property'>>

  /**
   * Whether every own key is known. An unknown spread or computed key
   * makes earlier definitions uncertain.
   */
  complete: boolean
}

/**
 * A known property node, confirmed absence, or an indeterminate lookup.
 */
export type StaticObjectProperty =
  | { kind: 'known'; property: NodeOfType<'Property'> }
  | { kind: 'missing' }
  | { kind: 'unknown' }

/**
 * Collects static own properties in source order without evaluating their values.
 *
 * @param node - The expression to resolve to an object literal.
 * @param [sourceCode] - Scope access for following aliases and computed keys.
 * @returns The known properties, or `undefined` if the root is unresolved,
 *   exceeds the property budget, or contains an accessor or `__proto__` key.
 *
 * @example
 * ```typescript
 * import { getStaticObject } from 'oxlint-plugin-kit'
 *
 * // Inside an ObjectExpression visitor for { a: 1, ...input, b: 2 }.
 * const object = getStaticObject(node)
 * object?.complete // false
 * object?.properties.has('a') // false
 * object?.properties.has('b') // true
 * ```
 */
export function getStaticObject(
  node: ESTree.Expression,
  sourceCode?: Pick<SourceCode, 'getScope'>,
): StaticObject | undefined {
  let remaining = MAX_SCOPED_STEPS

  function visit(
    input: ESTree.Expression,
    depth: number,
  ): StaticObject | undefined {
    if (depth > MAX_EVALUATION_DEPTH) {
      return undefined
    }

    const expression = sourceCode
      ? resolveExpression(input, sourceCode)
      : unwrapExpression(input)

    if (
      expression.type !== 'ObjectExpression' ||
      expression.properties.length > remaining
    ) {
      return undefined
    }

    remaining -= expression.properties.length
    const properties = new Map<string, NodeOfType<'Property'>>()
    let complete = true

    for (const property of expression.properties) {
      if (property.type === 'SpreadElement') {
        const spread = visit(property.argument, depth + 1)

        if (!spread?.complete) {
          properties.clear()
          complete = false
        }

        for (const [name, field] of spread?.properties ?? []) {
          properties.set(name, field)
        }

        continue
      }

      const key = getStaticPropertyName(property, sourceCode)

      if (property.kind !== 'init' || key === '__proto__') {
        return undefined
      }

      if (key === undefined) {
        properties.clear()
        complete = false
      } else {
        properties.set(key, property)
      }
    }

    return {
      node: expression,
      properties,
      complete,
    }
  }

  return visit(node, 0)
}

/**
 * Looks up a property, reporting absence only for complete objects.
 *
 * @param object - The result of `getStaticObject`, including `undefined`.
 * @param name - The own property name to look up.
 * @returns A `known` property, `missing` for a confirmed absence, or `unknown`
 *   when the object is unavailable or an unknown entry could supply the key.
 *
 * @example
 * ```typescript
 * import { getStaticObject, getStaticObjectProperty } from 'oxlint-plugin-kit'
 *
 * // Inside an ObjectExpression visitor for { timeout: delay() }.
 * const object = getStaticObject(node)
 * getStaticObjectProperty(object, 'timeout').kind // 'known'
 * getStaticObjectProperty(object, 'retry').kind // 'missing'
 * getStaticObjectProperty(undefined, 'retry').kind // 'unknown'
 * ```
 */
export function getStaticObjectProperty(
  object: StaticObject | undefined,
  name: string,
): StaticObjectProperty {
  const property = object?.properties.get(name)

  if (property) {
    return {
      kind: 'known',
      property,
    }
  }

  return {
    kind: object?.complete ? 'missing' : 'unknown',
  }
}
