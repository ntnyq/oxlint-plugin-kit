/**
 * Uppercases the ASCII word character after each matching hyphen.
 * @param name - Hyphenated name.
 * @returns The name with each matched hyphen removed and its following word character uppercased.
 *
 * @example
 * ```typescript
 * import { camelize } from 'oxlint-plugin-kit/vue'
 *
 * camelize('my-button') // 'myButton'
 * ```
 */
export function camelize(name: string): string {
  return name.replace(/-(\w)/g, (_, letter: string) => letter.toUpperCase())
}

/**
 * Separates non-initial capitals within words and lowercases the result.
 * @param name - Component or prop name.
 * @returns The lowercase name with a hyphen before each capital that follows a word character.
 *
 * @example
 * ```typescript
 * import { hyphenate } from 'oxlint-plugin-kit/vue'
 *
 * hyphenate('XMLHttpRequest') // 'x-m-l-http-request'
 * ```
 */
export function hyphenate(name: string): string {
  return name.replace(/\B[A-Z]/g, '-$&').toLowerCase()
}

/**
 * Uppercases only the first character.
 * @param name - Name whose initial case should change.
 * @returns The name with its remaining characters unchanged, or an empty string for empty input.
 *
 * @example
 * ```typescript
 * import { capitalize } from 'oxlint-plugin-kit/vue'
 *
 * capitalize('fooBAR') // 'FooBAR'
 * ```
 */
export function capitalize(name: string): string {
  return name.charAt(0).toUpperCase() + name.slice(1)
}

/**
 * Converts an event name to its listener key, preserving the empty string.
 * @param event - Event name without the listener prefix.
 * @returns The capitalized event prefixed with `on`, or an empty string for an empty event.
 *
 * @example
 * ```typescript
 * import { toHandlerKey } from 'oxlint-plugin-kit/vue'
 *
 * toHandlerKey('update:modelValue') // 'onUpdate:modelValue'
 * ```
 */
export function toHandlerKey(event: string): string {
  return event && `on${capitalize(event)}`
}

/**
 * Checks whether Vue treats a property key as an event listener.
 * @param key - Property name to inspect.
 * @returns Whether `on` is followed by a character outside `a`–`z`.
 *
 * @example
 * ```typescript
 * import { isOn } from 'oxlint-plugin-kit/vue'
 *
 * isOn('on:click') // true
 * ```
 */
export function isOn(key: string): boolean {
  return /^on[^a-z]/.test(key)
}

/**
 * Checks for the case-sensitive model update listener prefix.
 * @param key - Property name to inspect.
 * @returns Whether the key starts with `onUpdate:`, even if the model name is empty.
 *
 * @example
 * ```typescript
 * import { isModelListener } from 'oxlint-plugin-kit/vue'
 *
 * isModelListener('onUpdate:modelValue') // true
 * ```
 */
export function isModelListener(key: string): boolean {
  return key.startsWith('onUpdate:')
}

/**
 * Lists distinct component names in Vue's registration lookup order.
 * @param name - Component name as written at the use site.
 * @returns The original, camelized and capitalized camelized spellings, with duplicates removed.
 *
 * @example
 * ```typescript
 * import { getComponentNameCandidates } from 'oxlint-plugin-kit/vue'
 *
 * getComponentNameCandidates('my-button') // ['my-button', 'myButton', 'MyButton']
 * ```
 */
export function getComponentNameCandidates(name: string): string[] {
  const camel = camelize(name)

  return [...new Set([name, camel, capitalize(camel)])]
}
