/** 按页顺序生成缺失画面；任务写入 jobs，刷新后可以重新排队。 */
import { useCallback, useEffect, useRef, useState } from 'react'
import type { ComicDraft } from '@/lib/comic'
import { collectPanelTargets } from '@/lib/comic'
import { markInterruptedGenerations } from '@/lib/db/history'
import { enqueueJob, requeueInterruptedJobs, setJobStatus } from '@/lib/db/jobs'
import { requestPersistentStorage } from '@/lib/db/storage'
import { runPanelBatch } from './runPanelBatch'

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
      running.current = false
    }
  }, [projectId])

  const stop = useCallback(() => {
    controller.current?.abort()
  }, [])

  const enqueueAll = useCallback(
    async (draft: ComicDraft) => {
      if (!projectId || running.current) return
      // 在用户手势内请求持久化，降低浏览器在空间紧张时清理 IndexedDB 的概率。
      void requestPersistentStorage()
      const token = ++runToken.current
      const targets = collectPanelTargets(draft)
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
          pageIds: [...new Set(targets.map((target) => target.pageId))],
          slots: targets.length,
        },
      })

      try {
        await setJobStatus(job.id, 'running')
        const result = await runPanelBatch({
          projectId,
          draft,
          signal: abort.signal,
          mode: 'queue',
          autoSelect: false,
          candidateCount: draft.candidateCount,
          imageOptions: draft.imageOptions,
          quality: draft.quality,
          onProgress: ({ done, current }) => {
            if (token !== runToken.current) return
            setState((previous) => ({
              ...previous,
              done,
              current: current ? `P${current.pageIndex + 1} · 第 ${current.slot + 1} 格` : null,
            }))
          },
        })
        if (token !== runToken.current) return

        const failureText =
          result.failures.length > 0
            ? `完成 ${result.done}/${result.total}，${result.failures.length} 格失败：${result.failures
                .slice(0, 3)
                .map((item) => `${item.label} ${item.message}`)
                .join('；')}${result.failures.length > 3 ? '…' : ''}`
            : null
        setState((previous) => ({ ...previous, done: result.done, error: failureText }))
        await setJobStatus(
          job.id,
          result.aborted ? 'canceled' : result.failures.length > 0 ? 'failed' : 'done',
          failureText,
        )
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        if (token === runToken.current) setState((previous) => ({ ...previous, error: message }))
        await setJobStatus(job.id, 'failed', message)
      } finally {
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
