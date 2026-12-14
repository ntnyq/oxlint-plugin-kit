import type { Options, RuleMeta } from '@oxlint/plugins'
import type { DeepReadonly } from '../shared/types'

/**
 * Any JSON-compatible Oxlint option value.
 */
type JsonValue = Options[number]

/**
 * The positional shorthand accepted by Oxlint for option schemas.
 */
type NativeTupleSchema = Extract<RuleMeta['schema'], readonly unknown[]>

/**
 * Authoring input for a positional schema, including `as const` tuples.
 */
export type RuleTupleSchema = DeepReadonly<NativeTupleSchema>

/**
 * A primitive JSON value allowed in an inferred enumeration.
 */
type JsonPrimitive = Extract<JsonValue, string | number | boolean | null>

/**
 * Maps the listed object properties and marks schema-required keys as required.
 *
 * @template Schema - The enclosing object schema that supplies `required`.
 * @template Properties - The child schemas indexed by property name.
 */
type ObjectOptions<Schema, Properties extends object> = {
  [
    Key in keyof Properties as Key extends RequiredKeys<Schema> ? Key : never
  ]-?: SchemaValue<Properties[Key]>
} & {
  [
    Key in keyof Properties as Key extends RequiredKeys<Schema> ? never : Key
  ]?: SchemaValue<Properties[Key]>
}

/**
 * The union of required property names, or `never` when none are listed.
 *
 * @template Schema - The object schema whose `required` array to inspect.
 */
type RequiredKeys<Schema> = Schema extends { required: readonly (infer Key)[] }
  ? Key
  : never

/**
 * Infers declared properties and allows extra keys unless the schema closes
 * the object with `additionalProperties: false`.
 *
 * @template Schema - The object schema for a rule option or nested value.
 */
type SchemaObject<Schema> = Schema extends {
  properties: infer Properties extends object
}
  ? keyof Properties extends never
    ? EmptyObjectOptions<Schema>
    : ObjectOptions<Schema, Properties> &
        (Schema extends { additionalProperties: false }
          ? unknown
          : Record<string, unknown>)
  : EmptyObjectOptions<Schema>

/**
 * The option type for an object with no declared properties.
 *
 * @template Schema - The schema that determines whether extra keys are allowed.
 */
type EmptyObjectOptions<Schema> = Schema extends { additionalProperties: false }
  ? Record<string, never>
  : Record<string, unknown>

/**
 * Maps the supported JSON Schema types, defaulting to a JSON value for `{}`.
 *
 * @template Schema - The schema to interpret before applying its own `enum`.
 */
type SchemaType<Schema> = Schema extends { type: 'string' }
  ? string
  : Schema extends { type: 'number' | 'integer' }
    ? number
    : Schema extends { type: 'boolean' }
      ? boolean
      : Schema extends { type: 'null' }
        ? null
        : Schema extends { type: 'object' }
          ? SchemaObject<Schema>
          : Schema extends { type: 'array' }
            ? Schema extends { items: infer Item }
              ? SchemaValue<Item>[]
              : JsonValue[]
            : JsonValue

/**
 * Infers a value from a supported schema and applies literal enum constraints.
 *
 * @template Schema - A single option, object property, or array item schema.
 */
type SchemaValue<Schema> = Schema extends { enum: readonly (infer Value)[] }
  ? SchemaType<Schema> & Value
  : SchemaType<Schema>

/**
 * Checks for unsupported schema forms, including in child schemas.
 *
 * @template Schema - The schema or union of schemas to check for inference.
 */
type UnsupportedSchema<Schema> = Schema extends
  | { $ref: unknown }
  | { allOf: unknown }
  | { anyOf: unknown }
  | { oneOf: unknown }
  | { not: unknown }
  | { type: 'any' }
  | { type: readonly unknown[] }
  | { items: readonly unknown[] }
  | { patternProperties: unknown }
  | { dependencies: unknown }
  | { additionalProperties: object }
  ? true
  : Schema extends { enum: readonly unknown[] }
    ? Schema extends { enum: readonly JsonPrimitive[] }
      ? UnsupportedChildren<Schema>
      : true
    : UnsupportedChildren<Schema>

/**
 * Checks nested schemas and rejects required keys missing from `properties`.
 *
 * @template Schema - The parent schema whose `properties` or `items` to check.
 */
type UnsupportedChildren<Schema> = Schema extends {
  properties: infer Properties extends object
}
  ? Exclude<RequiredKeys<Schema>, keyof Properties> extends never
    ? UnsupportedSchema<Properties[keyof Properties]>
    : true
  : Schema extends { required: readonly [unknown, ...unknown[]] }
    ? true
    : Schema extends { items: infer Item }
      ? UnsupportedSchema<Item>
      : false

/**
 * Maps each position of a supported positional schema to the corresponding
 * option type. `defineTypedRuleFromSchema` requires defaults for the resulting
 * tuple so the rule can read each position directly.
 *
 * @template Schema - The positional tuple. Arrays of unknown length and tuples
 *   containing any unsupported schema resolve to `never`.
 */
export type RuleSchemaOptions<Schema extends RuleTupleSchema> =
  number extends Schema['length']
    ? never
    : true extends UnsupportedSchema<Schema[number]>
      ? never
      : MapSchemaOptions<Schema>

/**
 * Preserves the tuple positions when mapping each schema to an option value.
 *
 * @template Schema - The tuple already checked by `RuleSchemaOptions`.
 */
type MapSchemaOptions<Schema extends readonly unknown[]> = {
  readonly [Index in keyof Schema]: SchemaValue<Schema[Index]>
}
