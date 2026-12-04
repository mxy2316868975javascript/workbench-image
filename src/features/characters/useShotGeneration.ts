import { useCallback, useEffect, useRef, useState } from 'react'
import { useImageStream } from '@/hooks'
import type { CharacterImportShot, PreparedImage } from '@/lib/characters'
import { type ConsistencyScore, scoreImage } from '@/lib/consistency'
import { ENDPOINTS, isEndpointConfigured } from '@/lib/endpoints'
import { messageOf } from '@/lib/errors'
import { type GenerationOptions, nextSeed } from '@/lib/generation/types'
import { blobToDataUrl, dataUrlToBlob } from '@/lib/image-data'
import { prepareImageBlob, REFERENCE_MAX_EDGE } from '@/lib/image-file'
import { imageToDataUrl } from '@/lib/openai'
import { IMAGE_CONNECT_TIMEOUT_MS, IMAGE_IDLE_TIMEOUT_MS } from '@/lib/openai/timeouts'

import { runShotQueue } from './shotRun'

export type ShotStatus = 'idle' | 'queued' | 'streaming' | 'done' | 'error'

export interface ShotResult {
  prompt: string
  /** 本次实际生效的负向词，写历史用 */
  negativePrompt: string
  prepared: PreparedImage
  /** object URL，供预览；卸载时统一回收 */
  preview: string
  score: number | null
  issues: string[]
  seed: number | null
  attempts: number
}

interface UseShotGenerationOptions {
  generation: GenerationOptions
  onRunningChange: (running: boolean) => void
  onResult: (shot: CharacterImportShot, result: ShotResult) => void
  onError?: (shot: CharacterImportShot, message: string) => void
}

export interface RequestedShot {
  shot: CharacterImportShot
  prompt: string
  /** 本镜头实际生效的负向词；null 表示继承卡片级 */
  negativePrompt: string | null
  /** 本次请求的参考图 data URL，最多 3 张 */
  referenceDataUrls: string[]
  /** 参考图为空时，是否自动用本轮刚生成的封面兜底 */
  autoUseCover: boolean
  seed?: number
}

export interface UseShotGenerationResult {
  statuses: Record<string, ShotStatus>
  errors: Record<string, string>
  results: Record<string, ShotResult>
  activeShotId: string | null
  isRunning: boolean
  partialUrl: string | null
  generateAll: (shots: RequestedShot[]) => Promise<void>
  stop: () => void
}

interface GeneratedShot {
  prepared: PreparedImage
  sourceUrl: string
  score: ConsistencyScore | null
  seed: number | null
  attempts: number
  negativePrompt: string
}

/** 顺序消费图片流：一次一张，单张失败不影响后续。 */
export function useShotGeneration({
  generation,
  onRunningChange,
  onResult,
  onError,
}: UseShotGenerationOptions): UseShotGenerationResult {
  const runningChange = useRef(onRunningChange)
  runningChange.current = onRunningChange
  const onResultRef = useRef(onResult)
  onResultRef.current = onResult
  const onErrorRef = useRef(onError)
  onErrorRef.current = onError
  const generationRef = useRef(generation)
  generationRef.current = generation

  const streamErrorRef = useRef<string | null>(null)
  const stream = useImageStream({
    onError: (error) => {
      streamErrorRef.current = messageOf(error)
    },
  })

  const [statuses, setStatuses] = useState<Record<string, ShotStatus>>({})
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [results, setResults] = useState<Record<string, ShotResult>>({})
  const [activeShotId, setActiveShotId] = useState<string | null>(null)
  const [isRunning, setIsRunning] = useState(false)

  const run = useRef<AbortController | null>(null)
  const previewUrls = useRef<string[]>([])
  useEffect(
    () => () => {
      run.current?.abort()
      for (const url of previewUrls.current) URL.revokeObjectURL(url)
      previewUrls.current = []
    },
    [],
  )

  const stop = useCallback(() => {
    if (!run.current) return
    run.current.abort()
    run.current = null
    stream.reset()
    setStatuses((previous) =>
      Object.fromEntries(
        Object.entries(previous).map(([id, status]) => [
          id,
          status === 'queued' || status === 'streaming' ? 'idle' : status,
        ]),
      ),
    )
    setActiveShotId(null)
    setIsRunning(false)
    runningChange.current(false)
  }, [stream.reset])

  const generateOne = async (
    request: RequestedShot,
    referenceDataUrls: string[],
    seed: number | undefined,
    signal: AbortSignal,
  ): Promise<GeneratedShot> => {
    if (!isEndpointConfigured(ENDPOINTS.image)) throw Error('请先在 .env 配置图片端点和模型')
    if (!request.prompt.trim()) throw Error('提示词为空')

    const options = generationRef.current
    const references = referenceDataUrls.slice(0, 3)
    const negativePrompt = (request.negativePrompt ?? options.negativePrompt).trim()
    streamErrorRef.current = null
    const result = await stream.start(
      { baseUrl: ENDPOINTS.image.baseUrl, apiKey: '' },
      {
        model: ENDPOINTS.image.model.trim(),
        prompt: request.prompt,
        size: request.shot.size,
        n: 1,
        referenceImages: references.length
          ? references.map((dataUrl, index) => ({ dataUrl, name: `character-reference-${index + 1}.webp` }))
          : undefined,
        referenceMode: ENDPOINTS.image.refMode,
        inputFidelity: references.length && ENDPOINTS.image.refMode === 'edits' ? 'high' : undefined,
        seed,
        negativePrompt: negativePrompt || undefined,
        extra: { response_format: 'b64_json' },
      },
      { connectTimeoutMs: IMAGE_CONNECT_TIMEOUT_MS, idleTimeoutMs: IMAGE_IDLE_TIMEOUT_MS },
    )
    signal.throwIfAborted()
    const image = result?.images.find((item) => item.b64Json) ?? result?.images[0]
    if (!image) throw Error(streamErrorRef.current ?? '端点没有返回图片')
    const url = imageToDataUrl(image)
    if (!url) throw Error('生成结果缺少图片数据')

    let blob: Blob
    if (url.startsWith('data:')) blob = dataUrlToBlob(url)
    else {
      const response = await fetch(url, { signal })
      if (!response.ok) throw Error(`下载生成图失败（HTTP ${response.status}）`)
      blob = await response.blob()
    }
    signal.throwIfAborted()
    const prepared = await prepareImageBlob(blob, undefined, { maxEdge: REFERENCE_MAX_EDGE })
    const score =
      options.consistency.mode === 'off'
        ? null
        : await scoreImage(
            { baseUrl: ENDPOINTS.text.baseUrl, apiKey: '' },
            ENDPOINTS.text.model,
            references,
            url,
            signal,
          )
    return { prepared, sourceUrl: url, score, seed: image.seed ?? seed ?? null, attempts: 1, negativePrompt }
  }

  /** 低于阈值时换 seed 重试；保留分数更高的一张。 */
  const generateWithRetry = async (
    request: RequestedShot,
    referenceDataUrls: string[],
    signal: AbortSignal,
  ): Promise<GeneratedShot> => {
    const options = generationRef.current
    const baseSeed = request.seed ?? (options.seedMode === 'fixed' ? (options.seed ?? undefined) : undefined)
    let best = await generateOne(request, referenceDataUrls, baseSeed, signal)
    const threshold = options.consistency.threshold
    const maxRetries = options.consistency.mode === 'auto-retry' ? options.consistency.maxRetries : 0

    for (let attempt = 0; attempt < maxRetries; attempt += 1) {
      if (best.score === null || best.score.score >= threshold) break
      const retrySeed = nextSeed({ ...options, seedMode: 'fixed', seed: best.seed ?? 0 })
      const next = await generateOne(request, referenceDataUrls, retrySeed, signal)
      next.attempts = best.attempts + 1
      if (next.score === null || (best.score !== null && next.score.score > best.score.score)) best = next
    }
    return best
  }

  const generateAll = async (shots: RequestedShot[]) => {
    if (run.current || !shots.length) return
    const controller = new AbortController()
    const { signal } = controller
    run.current = controller
    setIsRunning(true)
    runningChange.current(true)
    setErrors({})
    setStatuses((previous) => ({
      ...previous,
      ...Object.fromEntries(shots.map(({ shot }) => [shot.id, 'queued' as const])),
    }))

    // 封面先跑，后续镜头才能拿它当兜底参考。
    const ordered = [...shots].sort((a, b) => Number(b.shot.role === 'cover') - Number(a.shot.role === 'cover'))
    let coverReference: string | null = null

    try {
      await runShotQueue(
        ordered,
        signal,
        async (request) => {
          setStatuses((previous) => ({ ...previous, [request.shot.id]: 'streaming' }))
          setActiveShotId(request.shot.id)
          const references =
            request.referenceDataUrls.length > 0
              ? request.referenceDataUrls
              : request.autoUseCover && coverReference
                ? [coverReference]
                : []
          const generated = await generateWithRetry(request, references, signal)
          if (request.shot.role === 'cover') {
            coverReference = await blobToDataUrl(generated.prepared.blob)
          }
          return generated
        },
        (request, generated) => {
          const preview = URL.createObjectURL(generated.prepared.blob)
          previewUrls.current.push(preview)
          const result: ShotResult = {
            prompt: request.prompt,
            negativePrompt: generated.negativePrompt,
            prepared: generated.prepared,
            preview,
            score: generated.score?.score ?? null,
            issues: generated.score?.issues ?? [],
            seed: generated.seed,
            attempts: generated.attempts,
          }
          setResults((previous) => ({ ...previous, [request.shot.id]: result }))
          setStatuses((previous) => ({ ...previous, [request.shot.id]: 'done' }))
          onResultRef.current(request.shot, result)
        },
        (request, cause) => {
          const message = messageOf(cause)
          setStatuses((previous) => ({ ...previous, [request.shot.id]: 'error' }))
          setErrors((previous) => ({ ...previous, [request.shot.id]: message }))
          onErrorRef.current?.(request.shot, message)
        },
      )
    } finally {
      if (run.current === controller && !signal.aborted) {
        run.current = null
        setIsRunning(false)
        runningChange.current(false)
        setActiveShotId(null)
      }
    }
  }

  const partialUrl = stream.isStreaming ? (stream.partials.at(-1)?.url ?? null) : null

  return {
    statuses,
    errors,
    results,
    activeShotId,
    isRunning,
    partialUrl,
    generateAll,
    stop,
  }
}
