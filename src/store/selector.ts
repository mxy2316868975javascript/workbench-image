import { useCallback, useRef, useSyncExternalStore } from 'react'

export interface ExternalStore<State> {
  subscribe: (listener: () => void) => () => void
  getState: () => State
}

export type EqualityFn<Value> = (previous: Value, next: Value) => boolean

/**
 * 为外部 Store 创建稳定的派生快照。
 * Store 更新时即使 selector 返回新对象，只要值相等也复用上一次引用。
 */
export function createSnapshotSelector<State, Selected>(
  store: ExternalStore<State>,
  selector: (state: State) => Selected,
  equality: EqualityFn<Selected> = Object.is,
): () => Selected {
  let lastState: State | undefined
  let lastSelected: Selected
  let initialized = false

  return () => {
    const state = store.getState()
    if (initialized && state === lastState) return lastSelected

    const selected = selector(state)
    if (initialized && equality(lastSelected, selected)) {
      lastState = state
      return lastSelected
    }

    initialized = true
    lastState = state
    lastSelected = selected
    return selected
  }
}

/** 浅比较对象，适合 selector 返回固定字段集合的场景。 */
export function shallowEqual<T extends Record<string, unknown>>(previous: T, next: T): boolean {
  if (Object.is(previous, next)) return true
  const previousKeys = Object.keys(previous)
  const nextKeys = Object.keys(next)
  if (previousKeys.length !== nextKeys.length) return false
  return previousKeys.every((key) => Object.is(previous[key], next[key]))
}

/**
 * 对现有单例 Store 提供带 selector 的 React 绑定。
 * 无参旧 Hook 继续保留，迁移可以按组件逐步进行。
 */
export function useExternalStoreSelector<State, Selected>(
  store: ExternalStore<State>,
  selector: (state: State) => Selected,
  equality: EqualityFn<Selected> = Object.is,
): Selected {
  const selectorRef = useRef(selector)
  const equalityRef = useRef(equality)
  selectorRef.current = selector
  equalityRef.current = equality

  const snapshotRef = useRef<(() => Selected) | null>(null)
  if (!snapshotRef.current) {
    let lastState: State | undefined
    let lastSelected: Selected
    let lastSelector = selector
    let lastEquality = equality
    let initialized = false

    snapshotRef.current = () => {
      const state = store.getState()
      const currentSelector = selectorRef.current
      const currentEquality = equalityRef.current
      if (initialized && state === lastState && currentSelector === lastSelector && currentEquality === lastEquality) {
        return lastSelected
      }

      const selected = currentSelector(state)
      if (initialized && currentEquality(lastSelected, selected)) {
        lastState = state
        lastSelector = currentSelector
        lastEquality = currentEquality
        return lastSelected
      }

      initialized = true
      lastState = state
      lastSelector = currentSelector
      lastEquality = currentEquality
      lastSelected = selected
      return selected
    }
  }

  const getSnapshot = useCallback(() => snapshotRef.current!(), [])
  return useSyncExternalStore(store.subscribe, getSnapshot, getSnapshot)
}
