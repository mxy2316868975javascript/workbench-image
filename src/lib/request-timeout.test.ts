import { afterEach, describe, expect, it, vi } from 'vitest'
import { createTimeoutSignal } from './request-timeout'

afterEach(() => {
  vi.useRealTimers()
})

describe('createTimeoutSignal', () => {
  it('到时 abort 并标记超时', () => {
    vi.useFakeTimers()
    const timeout = createTimeoutSignal(undefined, 1000)
    expect(timeout.signal.aborted).toBe(false)
    vi.advanceTimersByTime(999)
    expect(timeout.signal.aborted).toBe(false)
    vi.advanceTimersByTime(1)
    expect(timeout.timedOut()).toBe(true)
    expect(timeout.signal.aborted).toBe(true)
    timeout.dispose()
  })

  it('外部取消会转发，但不标记为超时', () => {
    const source = new AbortController()
    const timeout = createTimeoutSignal(source.signal, 60_000)
    source.abort()
    expect(timeout.signal.aborted).toBe(true)
    expect(timeout.timedOut()).toBe(false)
    timeout.dispose()
  })

  it('dispose 后不再触发超时', () => {
    vi.useFakeTimers()
    const timeout = createTimeoutSignal(undefined, 1000)
    timeout.dispose()
    vi.advanceTimersByTime(2000)
    expect(timeout.timedOut()).toBe(false)
    expect(timeout.signal.aborted).toBe(false)
  })
})
