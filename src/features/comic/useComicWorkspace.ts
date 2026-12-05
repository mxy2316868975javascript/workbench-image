import { useCallback, useEffect, useRef, useState } from 'react'
import { useBlocker } from 'react-router-dom'
import { type ComicDraft, createDefaultComicDraft } from '@/lib/comic'
import { type ComicPosition, loadProjectWorkspace, saveProjectDraft } from '@/lib/db/projectDraft'
import { messageOf } from '@/lib/errors'

interface Snapshot {
  projectId: string
  draft: ComicDraft
  position: ComicPosition
}
type SaveState = 'clean' | 'saving' | 'saved' | 'failed'

function emptySnapshot(projectId: string): Snapshot {
  return {
    projectId,
    draft: createDefaultComicDraft(),
    position: { tab: 'script', pageId: 'page-1' },
  }
}

export function useComicWorkspace(projectId: string | null, running: boolean, stop: () => void) {
  const [snapshot, setSnapshot] = useState<Snapshot>(() => emptySnapshot(projectId ?? ''))
  const latest = useRef(snapshot)
  const persisted = useRef(snapshot)
  const activeProject = useRef<string | null>(projectId)
  const [loaded, setLoaded] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [saveState, setSaveState] = useState<SaveState>('clean')
  const [saveError, setSaveError] = useState('')
  const [savedAt, setSavedAt] = useState<number | null>(null)
  const mounted = useRef(false)
  const timer = useRef<number | undefined>(undefined)
  const writing = useRef<Promise<boolean> | null>(null)

  // biome-ignore lint/correctness/useExhaustiveDependencies: 手动重试读取需要重新打开工作区。
  useEffect(() => {
    mounted.current = true
    activeProject.current = projectId
    if (!projectId) {
      setLoaded(false)
      return
    }

    let active = true
    setLoaded(false)
    setLoadError('')
    setSavedAt(null)
    void loadProjectWorkspace(projectId)
      .then(({ draft, position, updatedAt }) => {
        if (!active) return
        const initial = draft ?? createDefaultComicDraft()
        const pageId =
          initial.pages.find((page) => page.id === position?.pageId)?.id ?? initial.pages[0]?.id ?? 'page-1'
        const value: Snapshot = {
          projectId,
          draft: initial,
          position: { tab: position?.tab ?? 'script', pageId },
        }
        latest.current = persisted.current = value
        setSnapshot(value)
        setSaveState(draft ? 'saved' : 'clean')
        setSavedAt(draft ? updatedAt : null)
        setLoaded(true)
      })
      .catch((error) => {
        if (active) setLoadError(messageOf(error))
      })
    return () => {
      active = mounted.current = false
      window.clearTimeout(timer.current)
    }
  }, [projectId, attempt])

  // 一次只写一份；写入过程中继续编辑，就在提交后再写最新快照。
  const flush = useCallback((): Promise<boolean> => {
    window.clearTimeout(timer.current)
    if (writing.current) return writing.current
    if (latest.current === persisted.current) return Promise.resolve(true)
    if (!latest.current.projectId) return Promise.resolve(false)
    setSaveState('saving')
    const drain = async () => {
      try {
        while (latest.current !== persisted.current) {
          const value = latest.current
          if (!value.projectId) return false
          await saveProjectDraft(value.projectId, value.draft, value.position)
          persisted.current = value
        }
        if (mounted.current) {
          setSaveState('saved')
          setSaveError('')
          setSavedAt(Date.now())
        }
        return true
      } catch (error) {
        if (mounted.current) {
          setSaveError(messageOf(error))
          setSaveState('failed')
        }
        return false
      } finally {
        writing.current = null
      }
    }
    writing.current = drain()
    return writing.current
  }, [])

  // 页面隐藏/关闭时把最后一笔草稿落盘；IndexedDB 写入是 best-effort，但能覆盖大多数切页和刷新。
  useEffect(() => {
    const flushIfDirty = () => {
      if (latest.current !== persisted.current) void flush()
    }
    const onPageHide = () => flushIfDirty()
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') flushIfDirty()
    }
    window.addEventListener('pagehide', onPageHide)
    document.addEventListener('visibilitychange', onVisibilityChange)
    return () => {
      window.removeEventListener('pagehide', onPageHide)
      document.removeEventListener('visibilitychange', onVisibilityChange)
      flushIfDirty()
    }
  }, [flush])

  const edit = (next: Snapshot) => {
    if (!loaded || next.projectId !== activeProject.current) return
    latest.current = next
    setSnapshot(next)
    setSaveState('saving')
    setSaveError('')
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(flush, 800)
  }

  const setDraft = (recipe: (current: ComicDraft) => ComicDraft) => {
    const current = latest.current
    if (!current.projectId) return
    const draft = recipe(current.draft)
    if (draft === current.draft) return
    const pageId = draft.pages.some((page) => page.id === current.position.pageId)
      ? current.position.pageId
      : (draft.pages[0]?.id ?? 'page-1')
    edit({ ...current, draft, position: { ...current.position, pageId } })
  }

  const setPosition = (patch: Partial<ComicPosition>) => {
    const current = latest.current
    const position = { ...current.position, ...patch }
    if (position.pageId !== current.position.pageId || position.tab !== current.position.tab) {
      edit({ ...current, position })
    }
  }

  const blocker = useBlocker(() => running || latest.current !== persisted.current)
  const [leaveFailed, setLeaveFailed] = useState(false)
  const leaving = useRef(false)
  const leave = useCallback(async () => {
    if (blocker.state !== 'blocked' || leaving.current) return
    leaving.current = true
    const ok = await flush()
    leaving.current = false
    if (ok) blocker.proceed()
    else setLeaveFailed(true)
  }, [blocker, flush])
  useEffect(() => {
    if (blocker.state === 'blocked' && !running && !leaveFailed) void leave()
  }, [blocker.state, running, leaveFailed, leave])
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (!running && latest.current === persisted.current) return
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [running])

  return {
    ...snapshot,
    loaded,
    loadError,
    retryLoad: () => {
      setLoadError('')
      setAttempt((v) => v + 1)
    },
    saveState,
    saveError,
    savedAt,
    flush,
    setDraft,
    setPosition,
    departure:
      blocker.state === 'blocked' && (running || leaveFailed)
        ? {
            failed: leaveFailed,
            stay: () => {
              blocker.reset()
              setLeaveFailed(false)
            },
            leave: () => {
              if (running) stop()
              void leave()
            },
          }
        : null,
  }
}
