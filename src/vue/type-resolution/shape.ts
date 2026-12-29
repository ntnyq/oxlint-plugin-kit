import type { ESTree } from '@oxlint/plugins'

/**
 * Named property or method in a props, slots or emits type.
 */
type Member =
  | ESTree.TSPropertySignature
  | ESTree.TSMethodSignature
  | ESTree.TSMappedType

/**
 * Typed field with effective optionality and its original source location.
 */
export interface TypeField {
  /**
   * Distinguishes type members from runtime array and object entries.
   */
  kind: 'type'

  /**
   * File containing the key, or `undefined` for the linted script.
   */
  filename?: string | undefined

  /**
   * Original property, method or mapped type declaration.
   */
  node: Member

  /**
   * Source key for diagnostics, or the key parameter of a mapped type.
   */
  key: Member['key']

  /**
   * Effective name after key remapping, or `undefined` for a dynamic key.
   */
  name: string | undefined

  /**
   * Whether the member is optional after merging branches and applying type utilities.
   */
  optional: boolean
}

/**
 * Literal event from a callable emits declaration.
 */
export interface SignatureEvent {
  /**
   * Identifies an event declared in a TypeScript signature.
   */
  kind: 'type'

  /**
   * File containing the event literal, which may differ from the signature file.
   * Local literals have no filename.
   */
  filename?: string | undefined

  /**
   * Call signature or function type declaring the event.
   */
  node: ESTree.TSCallSignatureDeclaration | ESTree.TSFunctionType

  /**
   * String literal selected from the first parameter type.
   */
  key: ESTree.StringLiteral

  /**
   * Event name without the literal delimiters.
   */
  name: string
}

/**
 * A field and its deferred value for indexed access and conditional type checks.
 */
export interface Entry {
  /**
   * Declaration and source location retained for diagnostics.
   */
  field: TypeField | SignatureEvent

  /**
   * False when the name is absent from at least one union branch.
   */
  common?: boolean

  /**
   * Resolves the member value at the supplied recursion depth when a type annotation is available.
   */
  read?: ((depth: number) => Shape) | undefined
}

/**
 * A finite key can also supply the reporting location of an emit signature.
 */
export interface TypeKey {
  /**
   * String representation of the key, including numeric keys.
   */
  name: string

  /**
   * Original string literal, when available for reporting a signature event.
   */
  literal?: ESTree.StringLiteral

  /**
   * Optionality carried from `keyof` into a mapped type without an explicit modifier.
   */
  optional?: boolean

  /**
   * Whether the key represents a number literal rather than a string.
   */
  numeric?: boolean
}

/**
 * Missing fields or keys mean unresolved, while an empty list means known empty.
 */
export interface Shape {
  /**
   * Known members and event signatures in declaration order.
   */
  entries?: Entry[]

  /**
   * Finite literal keys available for enumeration.
   */
  keys?: TypeKey[]

  /**
   * Whether some union branches lack a complete key set.
   */
  incomplete?: boolean

  /**
   * Lowercase TypeScript keyword used in assignability checks.
   */
  primitive?: string

  /**
   * Union constituents retained for distributive conditional types.
   */
  alternatives?: Shape[]

  /**
   * Exact value of a boolean literal type.
   */
  booleanValue?: boolean

  /**
   * Reads an array element or tuple position at the given recursion depth.
   * An undefined index selects the union of all tuple elements.
   */
  element?: (index: number | undefined, depth: number) => Shape
}

/**
 * Combines alternatives without changing the underlying declarations.
 * @param inputs - Resolved constituent types.
 * @param union - Whether to combine a union instead of an intersection.
 * @returns A shape retaining known members, finite keys and any union alternatives.
 */
export function combineShapes(inputs: Shape[], union: boolean): Shape {
  const parts = [...new Set(inputs)].filter(
    part => !union || part.primitive !== 'never',
  )

  if (union && !parts.length) {
    return {
      primitive: 'never',
      keys: [],
    }
  }

  if (parts.length === 1) {
    return parts[0]!
  }

  const result: Shape = {}

  if (union) {
    result.alternatives = parts
  } else if (
    parts.length === 2
    && parts.some(part => part.primitive === 'string')
  ) {
    const keys = parts.find(part => part.keys)?.keys

    if (keys) {
      result.keys = keys.filter(key => !key.numeric)
    }
  }

  if (union && parts.some(part => part.keys)) {
    const keys = new Map<string, TypeKey>()

    for (const part of parts) {
      for (const key of part.keys ?? []) {
        if (!keys.has(key.name) || key.literal) {
          keys.set(key.name, key)
        }
      }
    }

    result.keys = [...keys.values()]
    result.incomplete = parts.some(part => !part.keys || part.incomplete)
  }

  if (!parts.some(part => part.entries)) {
    return result
  }

  result.entries = mergeEntries(parts, union)

  return result
}

/**
 * Keeps the first position and chooses a representative source node for each name.
 * @param parts - Constituent types in declaration order.
 * @param union - Whether a member must be required in every branch to remain required.
 * @returns Merged fields in first-seen order, with distinct signature literals preserved.
 */
export function mergeEntries(parts: Shape[], union: boolean): Entry[] {
  const entries: Entry[] = []
  const groups = new Map<string, Entry[]>()
  const seen = new Map<SignatureEvent['node'], Set<SignatureEvent['key']>>()

  for (const part of parts) {
    for (const entry of part.entries ?? []) {
      const { field } = entry

      if (!('optional' in field)) {
        const keys = seen.get(field.node) ?? new Set<SignatureEvent['key']>()

        if (!keys.has(field.key)) {
          keys.add(field.key)
          seen.set(field.node, keys)
          entries.push(entry)
        }

        continue
      }

      if (field.name === undefined) {
        entries.push(
          union
            ? { field: { ...field, optional: true }, common: false }
            : entry,
        )
        continue
      }

      const group = groups.get(field.name)

      if (group) {
        group.push(entry)
      } else {
        groups.set(field.name, [entry])
        entries.push(entry)
      }
    }
  }

  return entries.map(entry => {
    const { field } = entry

    if (!('optional' in field) || field.name === undefined) {
      return entry
    }

    const group = groups.get(field.name)!
    const required = group.filter(
      item => 'optional' in item.field && !item.field.optional,
    )
    const optional = union ? required.length !== parts.length : !required.length
    const selected = (optional ? group : required).at(-1)!
    const common = union
      ? group.length === parts.length
        && group.every(item => item.common !== false)
      : group.some(item => item.common !== false)
    const merged: Entry = {
      field: { ...selected.field, optional },
      common,
      read: entry.read,
    }

    if (group.length > 1) {
      // Shared generic arguments can reach the same deferred value through many paths.
      let cached: Shape | undefined

      merged.read = depth =>
        (cached ??= combineShapes(
          group.map(item => item.read?.(depth + 1) ?? {}),
          union,
        ))
    }

    return merged
  })
}

/**
 * Applies built-in mapped utilities to named members only, preserving source order.
 * @param name - Built-in `Partial`, `Required`, `Pick` or `Omit` utility.
 * @param input - Type whose members the utility transforms.
 * @param keys - Finite key set for `Pick` or `Omit`.
 * @returns The transformed members, or an unresolved shape if the input or required keys are unknown.
 */
export function applyUtilityType(
  name: string,
  input: Shape,
  keys?: Shape,
): Shape {
  if (!input.entries) {
    return {}
  }

  const filter = name === 'Pick' || name === 'Omit'

  if (filter && (!keys?.keys || keys.incomplete)) {
    return {}
  }

  const names = new Set(keys?.keys?.map(key => key.name))
  const entries: Entry[] = []

  for (const entry of input.entries) {
    const { field } = entry

    if (!('optional' in field)) {
      continue
    }

    if (!filter) {
      entries.push({
        ...entry,
        field: {
          ...field,
          optional: name === 'Partial' || entry.common === false,
        },
      })
    } else if (
      entry.common !== false
      && field.name !== undefined
      && names.has(field.name) === (name === 'Pick')
    ) {
      entries.push(entry)
    }
  }

  return {
    entries,
  }
}
