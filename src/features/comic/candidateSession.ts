import { createStore, type StoreApi } from 'zustand/vanilla'
import { MAX_CANDIDATES } from '../../lib/comic.ts'
import { messageOf } from '../../lib/errors.ts'

export type PanelSlot = 0 | 1
type Source = string | null
type Sources = readonly [Source, Source]
export type CandidateStatus = 'idle' | 'streaming' | 'done' | 'aborted' | 'error'

export interface CandidateGenerateResult {
  started: boolean
  status: CandidateStatus
  error?: string
}

interface CandidateSlot {
  candidates: string[]
  /** 候选 URL 到 comicImages 记录的映射；滚动出候选列表后会被清理 */
  imageIds: Record<string, string>
  /** 落库失败的候选 URL 到错误文案和历史 id；刷新前可重试 */
  unsaved: Record<string, { message: string; historyId?: string }>
  saveError: string | null
  trial: Source
  partial: Source
  status: CandidateStatus
  error: string | null
}
const EMPTY: CandidateSlot = {
  candidates: [],
  imageIds: {},
  unsaved: {},
  saveError: null,
  trial: null,
  partial: null,
  status: 'idle',
  error: null,
}
const keyOf = (pageId: string, slot: PanelSlot) => `${pageId}:${slot}`
type ImageFeedItem =
  | string
  | { partial: string }
  | { url: string; imageId?: string; saveError?: string; historyId?: string }
type ImageFeed = (signal: AbortSignal) => AsyncIterable<ImageFeedItem>

interface Session {
  slots: ReadonlyMap<string, CandidateSlot>
  generate: (
    pageId: string,
    slot: PanelSlot,
    feed: ImageFeed,
    options?: { signal?: AbortSignal },
  ) => Promise<CandidateGenerateResult>
  stop: (pageId: string, slot: PanelSlot) => void
  preview: (pageId: string, slot: PanelSlot, url: string) => void
  previewImage: (pageId: string, slot: PanelSlot, url: string, imageId: string) => void
  registerImage: (pageId: string, slot: PanelSlot, url: string, imageId: string) => void
  cancel: (pageId: string, slot: PanelSlot) => void
  confirm: (pageId: string, slot: PanelSlot, apply: (url: string) => void) => void
  getImageId: (pageId: string, slot: PanelSlot, url: string) => string | null
}

export const getSlot = (state: Session, pageId: string, slot: PanelSlot) =>
  state.slots.get(keyOf(pageId, slot)) ?? EMPTY

// 只保留最近使用的格；正在生成或等待确认的格不参与淘汰。按字符串长度额外限制大图占用。
export function createCandidateSession({ maxSlots = 8, maxCharsPerSlot = 16 * 1024 * 1024 } = {}) {
  const tasks = new Map<string, AbortController>()
  return createStore<Session>((set, get) => {
    function update(key: string, patch: Partial<CandidateSlot>) {
      const slots = new Map(get().slots)
      const previous = slots.get(key) ?? EMPTY
      slots.delete(key)
      if (slots.size >= maxSlots) {
        const oldest = [...slots].find(([id, slot]) => !tasks.has(id) && !slot.trial)
        if (!oldest) return false
        slots.delete(oldest[0])
      }
      slots.set(key, { ...previous, ...patch })
      set({ slots })
      return true
    }
    return {
      slots: new Map(),
      async generate(pageId, slot, feed, options = {}) {
        const key = keyOf(pageId, slot)
        if (tasks.has(key)) return { started: false, status: 'streaming' }
        if (options.signal?.aborted) return { started: false, status: 'aborted' }
        const controller = new AbortController()
        const onAbort = () => controller.abort()
        options.signal?.addEventListener('abort', onAbort, { once: true })
        tasks.set(key, controller)
        if (!update(key, { partial: null, status: 'streaming', error: null })) {
          tasks.delete(key)
          options.signal?.removeEventListener('abort', onAbort)
          return { started: false, status: 'idle' }
        }
        let skipped = false
        let result: CandidateGenerateResult | null = null
        try {
          for await (const item of feed(controller.signal)) {
            if (controller.signal.aborted) break
            if (typeof item !== 'string' && 'partial' in item) {
              if (item.partial.length <= maxCharsPerSlot) update(key, { partial: item.partial })
              continue
            }
            const image = typeof item === 'string' ? item : item.url
            const imageId = typeof item === 'string' ? undefined : item.imageId
            const saveError = typeof item === 'string' ? undefined : item.saveError
            const historyId = typeof item === 'string' ? undefined : item.historyId
            const { candidates, trial, imageIds, unsaved } = getSlot(get(), pageId, slot)
            if (!image || candidates.includes(image)) continue
            let chars = image.length + (trial?.length ?? 0)
            if (chars > maxCharsPerSlot) {
              skipped = true
              continue
            }
            const next = [image]
            for (const previous of candidates) {
              if (previous === trial || next.length >= MAX_CANDIDATES - (trial ? 1 : 0)) continue
              if (chars + previous.length > maxCharsPerSlot) continue
              next.push(previous)
              chars += previous.length
            }
            if (trial) next.push(trial)
            const nextImageIds = Object.fromEntries(Object.entries(imageIds).filter(([url]) => next.includes(url)))
            if (imageId) nextImageIds[image] = imageId
            const nextUnsaved = Object.fromEntries(Object.entries(unsaved).filter(([url]) => next.includes(url)))
            if (saveError) nextUnsaved[image] = { message: saveError, historyId }
            if (imageId) delete nextUnsaved[image]
            update(key, {
              candidates: next,
              imageIds: nextImageIds,
              unsaved: nextUnsaved,
              saveError: Object.values(nextUnsaved)[0]?.message ?? null,
              partial: null,
            })
          }
          const status: CandidateStatus = controller.signal.aborted ? 'aborted' : skipped ? 'error' : 'done'
          const error = skipped ? '部分图片超过本格候选缓存上限，未保留。' : null
          update(key, { status, error })
          result = { started: true, status, ...(error ? { error } : {}) }
        } catch (cause) {
          const status: CandidateStatus = controller.signal.aborted ? 'aborted' : 'error'
          const error = messageOf(cause)
          update(key, controller.signal.aborted ? { status: 'aborted' } : { status: 'error', error })
          result = { started: true, status, ...(status === 'error' ? { error } : {}) }
        } finally {
          tasks.delete(key)
          update(key, { partial: null })
          options.signal?.removeEventListener('abort', onAbort)
        }
        return result ?? { started: true, status: 'error', error: '生成没有返回结果' }
      },
      stop: (pageId, slot) => tasks.get(keyOf(pageId, slot))?.abort(),
      preview(pageId, slot, url) {
        if (getSlot(get(), pageId, slot).candidates.includes(url)) update(keyOf(pageId, slot), { trial: url })
      },
      previewImage(pageId, slot, url, imageId) {
        const current = getSlot(get(), pageId, slot)
        update(keyOf(pageId, slot), {
          trial: url,
          imageIds: { ...current.imageIds, [url]: imageId },
        })
      },
      registerImage(pageId, slot, url, imageId) {
        const current = getSlot(get(), pageId, slot)
        const unsaved = { ...current.unsaved }
        delete unsaved[url]
        update(keyOf(pageId, slot), {
          imageIds: { ...current.imageIds, [url]: imageId },
          unsaved,
          saveError: Object.values(unsaved)[0]?.message ?? null,
        })
      },
      cancel(pageId, slot) {
        if (getSlot(get(), pageId, slot).trial) update(keyOf(pageId, slot), { trial: null })
      },
      confirm(pageId, slot, apply) {
        const { trial } = getSlot(get(), pageId, slot)
        if (!trial) return
        apply(trial)
        get().cancel(pageId, slot)
      },
      getImageId(pageId, slot, url) {
        return getSlot(get(), pageId, slot).imageIds[url] ?? null
      },
    }
  })
}

export function canExportPage({
  selected,
  loaded,
  trials,
  fontReady,
}: {
  selected: Sources
  loaded: Sources
  trials: Sources
  fontReady: boolean
}): boolean {
  return fontReady && !trials.some(Boolean) && selected.every((src, index) => Boolean(src) && src === loaded[index])
}

export function guardRunningRequests(store: StoreApi<Session>, target: EventTarget) {
  const warn = (event: Event) => {
    event.preventDefault()
    if ('returnValue' in event && typeof BeforeUnloadEvent !== 'undefined' && event instanceof BeforeUnloadEvent)
      event.returnValue = ' '
  }
  const sync = ({ slots }: Session) => {
    if ([...slots.values()].some((slot) => slot.status === 'streaming')) target.addEventListener('beforeunload', warn)
    else target.removeEventListener('beforeunload', warn)
  }
  sync(store.getState())
  const unsubscribe = store.subscribe(sync)
  return () => {
    unsubscribe()
    target.removeEventListener('beforeunload', warn)
  }
}

export const candidateSession = createCandidateSession()
if (typeof window !== 'undefined') {
  const dispose = guardRunningRequests(candidateSession, window)
  import.meta.hot?.dispose(dispose)
}
