export { getVueApi, isVueApi } from './api/bindings'
export { getVueApiCall, isVueApiCall, isVueFile } from './api/calls'
export {
  camelize,
  capitalize,
  getComponentNameCandidates,
  hyphenate,
  isModelListener,
  isOn,
  toHandlerKey,
} from './casing'
export { getVueCompilerMacro, isVueCompilerMacro } from './macros/compiler'
export {
  getVueComponentName,
  getVueRegisteredComponents,
  getVueRegisteredDirectives,
  getVueSetupFunction,
} from './component/component'
export { getVueComponentOptions } from './component/options'
export {
  getVueComputedGetter,
  getVueComputedSetter,
} from './reactivity/computed'
export {
  BUILT_IN_VUE_LIFECYCLE_HOOKS,
  BUILT_IN_VUE_MACROS,
  BUILT_IN_VUE_REF_APIS,
} from './constants'
export {
  getDefineEmits,
  getDefineExpose,
  getDefineModel,
  getDefineProps,
  getDefineSlots,
} from './macros/declarations'
export { getVueEmits, getVueSlots } from './component/fields'
export {
  getVueProps,
  getVuePropDefaults,
  getVuePropsDestructure,
} from './component/props'
export {
  getVueRefSource,
  getVueWatchSources,
  isVueComputedCall,
  isVueLifecycleHookCall,
  isVueReactiveCall,
  isVueRef,
  isVueRefCall,
  isVueRefValue,
  isVueWatchCall,
} from './reactivity/reactivity'
export type { VueCompilerMacro, VueTypeOptions } from './types'
