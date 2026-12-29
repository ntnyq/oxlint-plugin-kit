/**
 * Built-in Vue script setup macro names.
 */
export const BUILT_IN_VUE_MACROS = [
  'defineProps',
  'defineEmits',
  'defineModel',
  'defineExpose',
  'defineOptions',
  'defineSlots',
  'withDefaults',
] as const

/**
 * Vue factories for individual refs, excluding computed values.
 */
export const BUILT_IN_VUE_REF_APIS = [
  'ref',
  'shallowRef',
  'customRef',
  'toRef',
  'useTemplateRef',
] as const

/**
 * Composition API component lifecycle hooks.
 */
export const BUILT_IN_VUE_LIFECYCLE_HOOKS = [
  'onBeforeMount',
  'onMounted',
  'onBeforeUpdate',
  'onUpdated',
  'onBeforeUnmount',
  'onUnmounted',
  'onActivated',
  'onDeactivated',
  'onErrorCaptured',
  'onRenderTracked',
  'onRenderTriggered',
  'onServerPrefetch',
] as const
