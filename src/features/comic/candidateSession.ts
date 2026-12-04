import { createStore, type StoreApi } from 'zustand/vanilla'
import { MAX_CANDIDATES } from '../../lib/comic.ts'
import { messageOf } from '../../lib/errors.ts'

export type PanelSlot = 0 | 1
type Source = string | null
type Sources = readonly [Source, Source]
type Status = 'idle' | 'streaming' | 'done' | 'aborted' | 'error'
interface CandidateSlot {
  candidates: string[]
  /** 候选 URL 到 comicImages 记录的映射；滚动出候选列表后会被清理 */
  imageIds: Record<string, string>
  trial: Source
  partial: Source
  status: Status
  error: string | null
}
const EMPTY: CandidateSlot = {
  candidates: [],
  imageIds: {},
  trial: null,
  partial: null,
  status: 'idle',
  error: null,
}
const keyOf = (pageId: string, slot: PanelSlot) => `${pageId}:${slot}`
type ImageFeed = (
  signal: AbortSignal,
) => AsyncIterable<string | { partial: string } | { url: string; imageId?: string }>

interface Session {
  slots: ReadonlyMap<string, CandidateSlot>
  generate: (pageId: string, slot: PanelSlot, feed: ImageFeed) => Promise<boolean>
  stop: (pageId: string, slot: PanelSlot) => void
  preview: (pageId: string, slot: PanelSlot, url: string) => void
  previewImage: (pageId: string, slot: PanelSlot, url: string, imageId: string) => void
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
      async generate(pageId, slot, feed) {
        const key = keyOf(pageId, slot)
        if (tasks.has(key)) return false
        const controller = new AbortController()
        tasks.set(key, controller)
        if (!update(key, { partial: null, status: 'streaming', error: null })) {
          tasks.delete(key)
          return false
        }
        let skipped = false
        try {
          for await (const item of feed(controller.signal)) {
            if (controller.signal.aborted) break
            if (typeof item !== 'string' && 'partial' in item) {
              if (item.partial.length <= maxCharsPerSlot) update(key, { partial: item.partial })
              continue
            }
            const image = typeof item === 'string' ? item : item.url
            const imageId = typeof item === 'string' ? undefined : item.imageId
            const { candidates, trial, imageIds } = getSlot(get(), pageId, slot)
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
            update(key, { candidates: next, imageIds: nextImageIds, partial: null })
          }
          update(key, {
            status: controller.signal.aborted ? 'aborted' : skipped ? 'error' : 'done',
            error: skipped ? '部分图片超过本格候选缓存上限，未保留。' : null,
          })
        } catch (error) {
          update(key, controller.signal.aborted ? { status: 'aborted' } : { status: 'error', error: messageOf(error) })
        } finally {
          tasks.delete(key)
          update(key, { partial: null })
        }
        return true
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
