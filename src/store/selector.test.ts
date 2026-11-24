import { describe, expect, it, vi } from 'vitest'
import { createSnapshotSelector, shallowEqual } from './selector'

type TestState = { count: number; label: string }

function makeStore(initial: TestState) {
  let state = initial
  const listeners = new Set<() => void>()
  return {
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    set(next: TestState) {
      state = next
      listeners.forEach((listener) => listener())
    },
  }
}

describe('external store selectors', () => {
  it('复用相同状态的快照，并在状态变化后重新计算', () => {
    const store = makeStore({ count: 1, label: 'one' })
    const selector = vi.fn((state: TestState) => ({ count: state.count }))
    const getSnapshot = createSnapshotSelector(store, selector, shallowEqual)

    const first = getSnapshot()
    const second = getSnapshot()

    expect(second).toBe(first)
    expect(selector).toHaveBeenCalledTimes(1)

    store.set({ count: 2, label: 'two' })
    const third = getSnapshot()

    expect(third).not.toBe(first)
    expect(third).toEqual({ count: 2 })
    expect(selector).toHaveBeenCalledTimes(2)
  })

  it('比较结果相等时保留上一次对象引用', () => {
    const store = makeStore({ count: 1, label: 'one' })
    const getSnapshot = createSnapshotSelector(
      store,
      (state) => ({ count: state.count }),
      shallowEqual,
    )

    const first = getSnapshot()
    store.set({ count: 1, label: 'changed-but-unrelated' })
    const second = getSnapshot()

    expect(second).toBe(first)
  })

  it('订阅取消后不再收到通知', () => {
    const store = makeStore({ count: 1, label: 'one' })
    const listener = vi.fn()
    const unsubscribe = store.subscribe(listener)

    store.set({ count: 2, label: 'two' })
    unsubscribe()
    store.set({ count: 3, label: 'three' })

    expect(listener).toHaveBeenCalledTimes(1)
  })

  it('shallowEqual 只比较自身字段引用', () => {
    const nested = { value: 1 }
    expect(shallowEqual({ nested }, { nested })).toBe(true)
    expect(shallowEqual({ nested }, { nested: { value: 1 } })).toBe(false)
    expect(shallowEqual({ value: 1 }, { value: 2 })).toBe(false)
  })
})
