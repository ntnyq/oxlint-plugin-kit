import type { ESTree, SourceCode } from '@oxlint/plugins'
import { unwrapExpression } from '../ast/nodes'
import type { NodeOfType } from '../ast/types'
import { getStaticPropertyName } from '../property-name'
import { resolveExpression } from '../resolve'
import { MAX_EVALUATION_DEPTH, MAX_SCOPED_STEPS } from './limits'

/** Object literal properties that survive all subsequent writes and spreads. */
export interface StaticObject {
  node: ESTree.ObjectExpression
  properties: ReadonlyMap<string, NodeOfType<'Property'>>
  complete: boolean
}

/** A known property node, confirmed absence, or an indeterminate lookup. */
export type StaticObjectProperty =
  | { kind: 'known'; property: NodeOfType<'Property'> }
  | { kind: 'missing' }
  | { kind: 'unknown' }

/** Collects static own properties in source order without evaluating their values. */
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

/** Looks up a property, reporting absence only for complete objects. */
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
