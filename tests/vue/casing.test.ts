import { expect, it } from 'vitest'
import {
  camelize,
  capitalize,
  getComponentNameCandidates,
  hyphenate,
  isModelListener,
  isOn,
  toHandlerKey,
} from '../../src/vue'

it('preserves Vue word boundaries and initial case', () => {
  expect(camelize('Foo_bar-baz')).toBe('Foo_barBaz')
  expect(camelize('a--b-1-')).toBe('a-B1-')
  expect(hyphenate('XMLHttpRequest')).toBe('x-m-l-http-request')
  expect(hyphenate('foo-Bar:Baz')).toBe('foo-bar:baz')
  expect(capitalize('fooBAR')).toBe('FooBAR')
  expect(capitalize('')).toBe('')
})

it('matches event keys and model listeners', () => {
  expect(toHandlerKey('update:modelValue')).toBe('onUpdate:modelValue')
  expect(toHandlerKey('')).toBe('')
  expect(
    ['onClick', 'on:click', 'on1', 'onclick', 'on', 'OnClick'].map(isOn),
  ).toEqual([true, true, true, false, false, false])
  expect(isModelListener('onUpdate:modelValue')).toBe(true)
  expect(isModelListener('onUpdate')).toBe(false)
  expect(isModelListener('onupdate:x')).toBe(false)
})

it('deduplicates candidates in registration lookup order', () => {
  expect(getComponentNameCandidates('my-button')).toEqual([
    'my-button',
    'myButton',
    'MyButton',
  ])
  expect(getComponentNameCandidates('myButton')).toEqual([
    'myButton',
    'MyButton',
  ])
  expect(getComponentNameCandidates('MyButton')).toEqual(['MyButton'])
})
