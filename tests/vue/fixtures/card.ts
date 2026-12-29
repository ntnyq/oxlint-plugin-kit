import type { Base, Names } from './base'

interface Card<T> extends Base {
  value: T
}

export default interface Slots {
  header?(): unknown
}

export type Props<T = { label: string }> = Card<T>
export type Events = (event: Names) => void
