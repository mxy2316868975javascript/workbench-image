/** 按页顺序生成缺失画面；任务写入 jobs，刷新后可以重新排队。 */
import { useCallback, useEffect, useRef, useState } from 'react'
import type { ComicDraft } from '@/lib/comic'
import { markInterruptedGenerations } from '@/lib/db/history'
import { enqueueJob, requeueInterruptedJobs, setJobStatus, updateJob } from '@/lib/db/jobs'
import { requestPersistentStorage } from '@/lib/db/storage'
import { candidateSession } from './candidateSession'
import { createPanelFeed } from './generatePanel'

export interface PanelQueueState {
  total: number
  done: number
  running: boolean
  current: string | null
  error: string | null
  interrupted: number
}

const EMPTY: PanelQueueState = {
  total: 0,
  done: 0,
  running: false,
  current: null,
  error: null,
  interrupted: 0,
}

export function usePanelQueue(projectId: string | null) {
  const [state, setState] = useState<PanelQueueState>(EMPTY)
  const controller = useRef<AbortController | null>(null)
  const running = useRef(false)
  const currentTarget = useRef<{ pageKey: string; slot: 0 | 1 } | null>(null)
  const runToken = useRef(0)

  useEffect(() => {
    setState(EMPTY)
    if (!projectId) return
    let active = true
    void requeueInterruptedJobs(projectId)
      .then((count) => {
        if (active && count > 0) setState((previous) => ({ ...previous, interrupted: count }))
      })
      .catch((error) => console.warn('[队列] 读取中断任务失败', error))
    void markInterruptedGenerations(projectId).catch((error) => console.warn('[队列] 收尾中断历史失败', error))
    return () => {
      active = false
      runToken.current += 1
      controller.current?.abort()
      if (currentTarget.current) {
        candidateSession.getState().stop(currentTarget.current.pageKey, currentTarget.current.slot)
        currentTarget.current = null
      }
      running.current = false
    }
  }, [projectId])

  const stop = useCallback(() => {
    controller.current?.abort()
    if (currentTarget.current) {
      candidateSession.getState().stop(currentTarget.current.pageKey, currentTarget.current.slot)
    }
  }, [])

  const enqueueAll = useCallback(
    async (draft: ComicDraft) => {
      if (!projectId || running.current) return
      // 在用户手势内请求持久化，降低浏览器在空间紧张时清理 IndexedDB 的概率。
      void requestPersistentStorage()
      const token = ++runToken.current
      const targets = draft.pages.flatMap((page) =>
        page.panels
          .map((panel, slot) => ({ page, panel, slot: slot as 0 | 1 }))
          .filter((item) => !item.panel.selectedImageId && !item.panel.selectedImage && item.panel.scene.trim()),
      )
      if (targets.length === 0) {
        setState((previous) => ({ ...previous, error: '没有需要生成的格子：先填写画面描述。' }))
        return
      }

      running.current = true
      const abort = new AbortController()
      controller.current = abort
      setState({ total: targets.length, done: 0, running: true, current: null, error: null, interrupted: 0 })

      const job = await enqueueJob({
        projectId,
        kind: 'comic-panels',
        payload: {
          pageIds: [...new Set(targets.map((item) => item.page.id))],
          slots: targets.length,
        },
      })

      try {
        await setJobStatus(job.id, 'running')
        for (const [index, target] of targets.entries()) {
          if (abort.signal.aborted || token !== runToken.current) break
          const pageKey = `${projectId}:${target.page.id}`
          currentTarget.current = { pageKey, slot: target.slot }
          setState((previous) => ({
            ...previous,
            current: `P${draft.pages.indexOf(target.page) + 1} · 第 ${target.slot + 1} 格`,
          }))
          const feed = await createPanelFeed({
            projectId,
            pageId: target.page.id,
            panel: target.panel,
            slot: target.slot,
            cast: draft.cast,
            style: draft.style,
            imageOptions: draft.imageOptions,
            quality: draft.quality,
            candidateCount: draft.candidateCount,
          })
          const started = await candidateSession.getState().generate(pageKey, target.slot, feed)
          if (token !== runToken.current) break
          if (!started) throw new Error(`P${index + 1} 正在生成或试排，跳过`)
          setState((previous) => ({ ...previous, done: previous.done + 1 }))
          await updateJob(job.id, { payload: { done: index + 1, total: targets.length } })
        }
        await setJobStatus(job.id, abort.signal.aborted ? 'canceled' : 'done')
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        if (token === runToken.current) setState((previous) => ({ ...previous, error: message }))
        await setJobStatus(job.id, 'failed', message)
      } finally {
        currentTarget.current = null
        if (token === runToken.current) {
          running.current = false
          controller.current = null
          setState((previous) => ({ ...previous, running: false, current: null }))
        }
      }
    },
    [projectId],
  )

  return { state, enqueueAll, stop }
}
