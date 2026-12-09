/** 单格候选生成：UI 按钮和批量队列共用同一条请求与落库逻辑。 */
import {
  buildCastPanelPrompt,
  type ComicCandidateCount,
  type ComicCastMember,
  type ComicPanelDraft,
  type ComicQuality,
  type ContentLanguage,
} from '@/lib/comic'
import { resolveCastReferences, resolveComicReferenceIds } from '@/lib/comicCast'
import { scoreCandidates } from '@/lib/consistency'
import { addGeneration, updateGeneration } from '@/lib/db/history'
import { ENDPOINTS } from '@/lib/endpoints'
import { messageOf } from '@/lib/errors'
import { type GenerationOptions, nextSeed } from '@/lib/generation/types'
import { imageToDataUrl, streamImage } from '@/lib/openai'
import { IMAGE_CONNECT_TIMEOUT_MS, IMAGE_IDLE_TIMEOUT_MS } from '@/lib/openai/timeouts'
import { persistComicImage } from './persistCandidate'

export interface PanelGenerationInput {
  projectId: string
  pageId: string
  panel: ComicPanelDraft
  slot: 0 | 1
  cast: ComicCastMember[]
  style: string
  imageOptions: GenerationOptions
  quality: ComicQuality
  candidateCount: ComicCandidateCount
  /** 生图 prompt 跟随项目内容语言。 */
  language: ContentLanguage
}

export type PanelFeed = (
  signal: AbortSignal,
) => AsyncGenerator<string | { partial: string } | { url: string; imageId?: string }>

export async function createPanelFeed(input: PanelGenerationInput): Promise<PanelFeed> {
  const { projectId, pageId, panel, slot, cast, style, imageOptions, quality, candidateCount, language } = input
  const castForPanel = panel.castIds.length > 0 ? cast.filter((member) => panel.castIds.includes(member.id)) : cast
  const prompt =
    panel.promptOverride?.trim() ||
    buildCastPanelPrompt(castForPanel, style, panel.scene, {
      caption: panel.title,
      action: panel.action,
      expression: panel.expression,
      shot: panel.shot,
      composition: panel.composition,
      props: panel.props,
      negativePrompt: imageOptions.negativePrompt,
      language,
    })

  const castReferences = await resolveCastReferences(castForPanel)
  const references = [
    ...Array.from(castReferences.values()).flatMap((urls) => urls.slice(0, 1)),
    ...(await resolveComicReferenceIds(panel.referenceIds)),
  ].slice(0, 3)
  const seed = imageOptions.seedMode === 'fixed' ? (imageOptions.seed ?? undefined) : undefined

  return async function* panelFeed(signal) {
    const startedAt = Date.now()
    const imageIds: string[] = []
    let bestScore: number | null = null
    let retried = false
    let batchUrls: string[] = []
    const targetId = `${pageId}:${slot}`
    const historyBase = {
      id: crypto.randomUUID(),
      projectId,
      characterId: null,
      surface: 'comic' as const,
      targetId,
      prompt,
      negativePrompt: imageOptions.negativePrompt,
      seed: seed ?? null,
      params: {
        pageId,
        slot,
        n: candidateCount,
        size: '1536x1024',
        quality,
        model: ENDPOINTS.image.model,
        refMode: ENDPOINTS.image.refMode,
        outputFormat: 'png',
        castIds: castForPanel.map((member) => member.id),
        referenceCount: references.length,
      },
      createdAt: startedAt,
    }

    const updateHistory = async (patch: Parameters<typeof updateGeneration>[1]) => {
      try {
        await updateGeneration(historyBase.id, patch)
      } catch (error) {
        console.warn('[comic] 生成历史更新失败', error)
      }
    }

    // 先写 running 记录：即使页面中途关闭，已落库的候选图也能在历史里找回。
    try {
      await addGeneration({
        ...historyBase,
        status: 'running',
        imageIds: [],
        score: null,
        error: null,
        elapsedMs: null,
      })
    } catch (error) {
      console.warn('[comic] 生成历史创建失败', error)
    }

    const runBatch = async function* (batchSeed: number | undefined) {
      batchUrls = []
      const events = streamImage(
        { baseUrl: ENDPOINTS.image.baseUrl, apiKey: '' },
        {
          model: ENDPOINTS.image.model,
          prompt,
          n: candidateCount,
          size: '1536x1024',
          quality,
          outputFormat: 'png',
          partialImages: 0,
          referenceImages: references.length
            ? references.map((dataUrl, index) => ({ dataUrl, name: `cast-reference-${index + 1}.webp` }))
            : undefined,
          referenceMode: ENDPOINTS.image.refMode,
          inputFidelity: references.length && ENDPOINTS.image.refMode === 'edits' ? 'high' : undefined,
          seed: batchSeed,
          negativePrompt: imageOptions.negativePrompt.trim() || undefined,
        },
        {
          signal,
          connectTimeoutMs: IMAGE_CONNECT_TIMEOUT_MS,
          idleTimeoutMs: IMAGE_IDLE_TIMEOUT_MS,
          logLabel: `第 ${slot + 1} 格候选图`,
        },
      )

      for await (const event of events) {
        if (event.type === 'done') continue
        const url = imageToDataUrl(event.image)
        if (!url) continue
        if (event.type === 'partial') {
          yield { partial: url }
          continue
        }
        const saved = await persistComicImage({
          projectId,
          pageId,
          slot,
          kind: 'candidate',
          source: url,
          prompt,
          negativePrompt: imageOptions.negativePrompt,
          seed: batchSeed ?? null,
        })
        if (saved.ok) {
          imageIds.push(saved.record.id)
          await updateHistory({ imageIds: [...imageIds] })
        }
        batchUrls.push(url)
        yield saved.ok
          ? { url, imageId: saved.record.id }
          : { url, saveError: saved.message, historyId: historyBase.id }
      }
    }

    const scoreBatch = async (urls: string[]): Promise<number | null> => {
      if (imageOptions.consistency.mode === 'off' || references.length === 0 || urls.length === 0) return null
      const scores = await scoreCandidates({
        endpoint: { baseUrl: ENDPOINTS.text.baseUrl, apiKey: '' },
        model: ENDPOINTS.text.model,
        references,
        candidates: urls,
        signal,
      })
      const top = scores.reduce((max, item) => Math.max(max, item?.score ?? -1), -1)
      return top >= 0 ? top : null
    }

    try {
      yield* runBatch(seed)
      bestScore = await scoreBatch(batchUrls)

      if (
        imageOptions.consistency.mode === 'auto-retry' &&
        imageOptions.consistency.maxRetries > 0 &&
        bestScore !== null &&
        bestScore < imageOptions.consistency.threshold
      ) {
        retried = true
        const retrySeed = nextSeed({ ...imageOptions, seedMode: 'fixed', seed: seed ?? 0 })
        yield* runBatch(retrySeed)
        const retryScore = await scoreBatch(batchUrls)
        if (retryScore !== null && (bestScore === null || retryScore > bestScore)) bestScore = retryScore
      }

      await updateHistory({
        params: { ...historyBase.params, retried },
        status: 'done',
        imageIds,
        score: bestScore,
        error: null,
        elapsedMs: Date.now() - startedAt,
      })
    } catch (error) {
      await updateHistory({
        params: { ...historyBase.params, retried },
        status: signal.aborted ? 'aborted' : 'error',
        imageIds,
        score: bestScore,
        error: messageOf(error),
        elapsedMs: Date.now() - startedAt,
      })
      throw error
    }
  }
}
