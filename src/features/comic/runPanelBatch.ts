/** 批量生图共用服务：画布队列和工作流内页都走这里，统一守卫、停止和失败统计。 */
import type { ComicCandidateCount, ComicDraft, ComicPanelTarget, ComicQuality } from '@/lib/comic'
import { collectPanelTargets, panelGenerationBlocker } from '@/lib/comic'
import { updateComicImageKind } from '@/lib/db/comicImages'
import { messageOf } from '@/lib/errors'
import type { GenerationOptions } from '@/lib/generation/types'
import { candidateSession, getSlot } from './candidateSession'
import { createPanelFeed } from './generatePanel'

export interface PanelBatchFailure {
  label: string
  message: string
}

export interface PanelBatchProgress {
  done: number
  total: number
  current: ComicPanelTarget | null
}

export interface PanelBatchInput {
  projectId: string
  draft: ComicDraft
  signal: AbortSignal
  mode: 'workflow' | 'queue'
  autoSelect: boolean
  candidateCount: ComicCandidateCount
  imageOptions: GenerationOptions
  quality: ComicQuality
  onProgress?: (progress: PanelBatchProgress) => void
  /** 自动选用时由调用方写 draft 并 flush；服务只负责落库 kind。 */
  onSelect?: (target: ComicPanelTarget, imageId: string) => Promise<void> | void
}

export interface PanelBatchResult {
  done: number
  total: number
  failures: PanelBatchFailure[]
  aborted: boolean
}

function labelOf(target: ComicPanelTarget): string {
  return `P${target.pageIndex + 1}-${target.slot + 1}`
}

export async function runPanelBatch(input: PanelBatchInput): Promise<PanelBatchResult> {
  const targets = collectPanelTargets(input.draft)
  const total = targets.length
  const failures: PanelBatchFailure[] = []
  let done = 0

  for (const target of targets) {
    if (input.signal.aborted) return { done, total, failures, aborted: true }
    const label = labelOf(target)
    const blocker = panelGenerationBlocker(target.panel)
    if (blocker) {
      failures.push({ label, message: blocker })
      continue
    }

    input.onProgress?.({ done, total, current: target })
    const pageKey = `${input.projectId}:${target.pageId}`
    try {
      const feed = await createPanelFeed({
        projectId: input.projectId,
        pageId: target.pageId,
        panel: target.panel,
        slot: target.slot,
        cast: input.draft.cast,
        style: input.draft.style,
        imageOptions: input.imageOptions,
        quality: input.quality,
        candidateCount: input.candidateCount,
        language: input.draft.contentLanguage,
      })
      const result = await candidateSession.getState().generate(pageKey, target.slot, feed, {
        signal: input.signal,
      })
      if (result.status === 'aborted') {
        return { done, total, failures, aborted: true }
      }
      if (!result.started) {
        failures.push({ label, message: '这一格正在生成或试排，已跳过' })
        continue
      }
      if (result.status !== 'done') {
        failures.push({ label, message: result.error ?? '生成失败' })
        continue
      }

      if (input.autoSelect) {
        const slot = getSlot(candidateSession.getState(), pageKey, target.slot)
        const picked = slot.candidates.find((url) => Boolean(slot.imageIds[url]))
        if (!picked) {
          failures.push({ label, message: '没有可用的已存档候选图' })
          continue
        }
        const imageId = slot.imageIds[picked]
        if (!imageId) {
          failures.push({ label, message: '候选图没有对应的存档记录' })
          continue
        }
        await input.onSelect?.(target, imageId)
        await updateComicImageKind(imageId, 'selected')
      }

      done += 1
    } catch (error) {
      if (input.signal.aborted) return { done, total, failures, aborted: true }
      failures.push({ label, message: messageOf(error) })
    } finally {
      input.onProgress?.({ done, total, current: null })
    }
  }

  return { done, total, failures, aborted: input.signal.aborted }
}
