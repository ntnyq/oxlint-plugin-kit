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
 * The required keys from a literal object schema.
 */
type RequiredKeys<Schema> = Schema extends { required: readonly (infer Key)[] }
  ? Key
  : never

/**
 * JSON object options with or without particular declared properties.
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
 * An object schema without declared properties.
 */
type EmptyObjectOptions<Schema> = Schema extends { additionalProperties: false }
  ? Record<string, never>
  : Record<string, unknown>

/**
 * Maps the supported JSON Schema types, defaulting to a JSON value for `{}`.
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
 */
type SchemaValue<Schema> = Schema extends { enum: readonly (infer Value)[] }
  ? SchemaType<Schema> & Value
  : SchemaType<Schema>

/**
 * Checks for unsupported schema forms, including in child schemas.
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
 * Checks object and array child schemas supported by the inference helper.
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
 * @template Schema - The literal positional schema. Unsupported forms resolve to `never`.
 */
export type RuleSchemaOptions<Schema extends RuleTupleSchema> =
  number extends Schema['length']
    ? never
    : true extends UnsupportedSchema<Schema[number]>
      ? never
      : MapSchemaOptions<Schema>

/**
 * Preserves the tuple positions when mapping each schema to an option value.
 */
type MapSchemaOptions<Schema extends readonly unknown[]> = {
  readonly [Index in keyof Schema]: SchemaValue<Schema[Index]>
}
