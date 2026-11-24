import type { XhsNote } from '../../src/lib/xhs'

export interface CacheEntry {
  note: XhsNote
  warning?: string
  expiresAt: number
}

export interface XhsRuntimeCache {
  get(key: string): CacheEntry | null
  set(key: string, note: XhsNote, warning?: string): void
  runSerialized<T>(task: () => Promise<T>): Promise<T>
  clear(): void
}

const CACHE_TTL_MS = 5 * 60 * 1000
const CACHE_MAX = 20

export function createXhsRuntimeCache(now: () => number = Date.now): XhsRuntimeCache {
  const noteCache = new Map<string, CacheEntry>()
  let egoQueue: Promise<unknown> = Promise.resolve()

  return {
    get(key) {
      const entry = noteCache.get(key)
      if (!entry) return null
      if (entry.expiresAt <= now()) {
        noteCache.delete(key)
        return null
      }
      return entry
    },
    set(key, note, warning) {
      if (!key) return
      if (noteCache.size >= CACHE_MAX) {
        const oldest = noteCache.keys().next().value
        if (oldest) noteCache.delete(oldest)
      }
      noteCache.set(key, { note, warning, expiresAt: now() + CACHE_TTL_MS })
    },
    runSerialized(task) {
      const run = egoQueue.then(task, task)
      egoQueue = run.then(
        () => undefined,
        () => undefined,
      )
      return run
    },
    clear() {
      noteCache.clear()
      egoQueue = Promise.resolve()
    },
  }
}
