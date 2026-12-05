import { useEffect, useState } from 'react'
import { clearLabSession, loadLabSession, saveLabSession } from '@/lib/db/labSession'
import { getProject } from '@/lib/db/projects'
import { messageOf } from '@/lib/errors'
import type { XhsNote } from '@/lib/xhs'
import { decodeLabSession, type EncodedLabSession, encodeLabSession, LAB_SESSION_VERSION } from './labSessionSnapshot'
import { useLabFlowStore } from './useLabFlowStore'
import { labFlowReducer } from './workflow/model'

export type LabSessionSaveState = 'idle' | 'saving' | 'saved' | 'failed'

export interface LabSessionStatus {
  hydrating: boolean
  saveState: LabSessionSaveState
  saveError: string | null
  /** 本次页面是否从上次会话恢复；用于跳过入场动画 */
  restored: boolean
}

let hydrated = false
let restoredFromSession = false
let hydratePromise: Promise<void> | null = null

async function hydrate(): Promise<void> {
  try {
    const loaded = await loadLabSession()
    if (!loaded) return
    const decoded = decodeLabSession(loaded)
    if (!decoded) {
      useLabFlowStore.setState({ notice: '上次创作数据无法识别，已从空白开始。' })
      return
    }

    restoredFromSession = true
    let patch = decoded.patch
    let notice = decoded.notice
    if (patch.project) {
      try {
        const project = await getProject(patch.project.id)
        if (project) {
          // 项目名/封面可能已在 /image 改过，以项目表为准。
          patch = { ...patch, project }
        } else {
          patch = {
            ...patch,
            project: null,
            savedReferences: 0,
            referenceFailures: 0,
            // 项目已删除时不要把保存/完成节点继续标成成功。
            flow: labFlowReducer(patch.flow, { type: 'node/reset', nodes: ['save', 'done'] }),
          }
          notice = `${notice}；上次项目已删除，可重新生成分镜`
        }
      } catch {
        // 项目校验失败不阻塞会话恢复；保留快照里的项目引用。
      }
    }

    useLabFlowStore.setState({ ...patch, notice })
  } catch (cause) {
    useLabFlowStore.setState({ notice: `读取上次创作失败：${messageOf(cause)}` })
  }
}

function hydrateOnce(): Promise<void> {
  if (hydrated) return Promise.resolve()
  if (!hydratePromise) {
    hydratePromise = hydrate().finally(() => {
      hydrated = true
    })
  }
  return hydratePromise
}

interface PendingSession {
  snapshot: EncodedLabSession['snapshot']
  images: EncodedLabSession['images']
  note: XhsNote | null
}

type StatusHandler = (state: LabSessionSaveState, error: string | null) => void

function startPersistence(onStatus: StatusHandler): () => void {
  const initial = encodeLabSession(useLabFlowStore.getState())
  let latest: PendingSession | null = null
  let dirty = false
  let hadData = initial.hasData
  let lastSavedNote = initial.note
  let timer: number | null = null
  let disposed = false
  let queue: Promise<void> = Promise.resolve()

  if (initial.hasData) onStatus('saved', null)

  const clearTimer = () => {
    if (timer !== null) {
      window.clearTimeout(timer)
      timer = null
    }
  }

  const enqueue = (task: () => Promise<void>) => {
    queue = queue.then(task, task)
    return queue
  }

  const saveLatest = () =>
    enqueue(async () => {
      if (!latest || !dirty) return
      if (!disposed) onStatus('saving', null)
      let failed = false

      while (dirty && latest) {
        const pending = latest
        dirty = false
        const images = pending.note !== lastSavedNote ? pending.images : undefined
        try {
          await saveLabSession(pending.snapshot, LAB_SESSION_VERSION, images)
          lastSavedNote = pending.note
        } catch (cause) {
          dirty = true
          failed = true
          if (!disposed) onStatus('failed', messageOf(cause))
          break
        }
      }

      if (!failed && !disposed) onStatus('saved', null)
    })

  const flush = () => {
    clearTimer()
    if (!latest || !dirty) return
    void saveLatest()
  }

  const schedule = () => {
    if (timer !== null) return
    timer = window.setTimeout(() => {
      timer = null
      void saveLatest()
    }, 800)
  }

  const unsubscribe = useLabFlowStore.subscribe((state) => {
    const encoded = encodeLabSession(state)
    if (!encoded.hasData) {
      if (!hadData) return
      // 先取消待写快照，再排队清库；清库不会覆盖随后新输入的内容。
      hadData = false
      latest = null
      dirty = false
      lastSavedNote = null
      clearTimer()
      void enqueue(async () => {
        try {
          await clearLabSession()
          if (!disposed) onStatus('idle', null)
        } catch (cause) {
          if (!disposed) onStatus('failed', messageOf(cause))
        }
      })
      return
    }

    hadData = true
    latest = {
      snapshot: encoded.snapshot,
      images: encoded.images,
      note: encoded.note,
    }
    dirty = true
    schedule()
  })

  const onPageHide = () => flush()
  const onVisibilityChange = () => {
    if (document.visibilityState === 'hidden') flush()
  }

  window.addEventListener('pagehide', onPageHide)
  document.addEventListener('visibilitychange', onVisibilityChange)

  return () => {
    unsubscribe()
    window.removeEventListener('pagehide', onPageHide)
    document.removeEventListener('visibilitychange', onVisibilityChange)
    clearTimer()
    // 卸载去 /image 时尽量把最后一笔小 JSON 落盘；这是 best-effort，不阻塞路由。
    void saveLatest()
    disposed = true
  }
}

export function useLabSession(): LabSessionStatus {
  const [hydrating, setHydrating] = useState(!hydrated)
  const [saveState, setSaveState] = useState<LabSessionSaveState>('idle')
  const [saveError, setSaveError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    let cleanup: (() => void) | null = null

    void hydrateOnce().then(() => {
      if (!active) return
      setHydrating(false)
      cleanup = startPersistence((state, error) => {
        if (!active) return
        setSaveState(state)
        setSaveError(error)
      })
    })

    return () => {
      active = false
      cleanup?.()
    }
  }, [])

  return { hydrating, saveState, saveError, restored: restoredFromSession }
}
