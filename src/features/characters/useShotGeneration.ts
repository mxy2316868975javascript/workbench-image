import { useCallback, useEffect, useRef, useState } from 'react'
import { useImageStream } from '@/hooks'
import type { CharacterImportShot, PreparedImage } from '@/lib/characters'
import { ENDPOINTS, isEndpointConfigured } from '@/lib/endpoints'
import { messageOf } from '@/lib/errors'
import { dataUrlToBlob } from '@/lib/image-data'
import { prepareImageBlob } from '@/lib/image-file'
import { imageToDataUrl } from '@/lib/openai'

import { runShotQueue } from './shotRun'

export type ShotStatus = 'idle' | 'queued' | 'streaming' | 'done' | 'error'

export interface ShotResult {
  prompt: string
  prepared: PreparedImage
  /** object URL，供预览；卸载时统一回收 */
  preview: string
}

interface UseShotGenerationOptions {
  onRunningChange: (running: boolean) => void
  onResult: (shot: CharacterImportShot, result: ShotResult) => void
  onError?: (shot: CharacterImportShot, message: string) => void
}

export interface RequestedShot {
  shot: CharacterImportShot
  prompt: string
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

/** 顺序消费图片流：一次一张，单张失败不影响后续。 */
export function useShotGeneration({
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
    try {
      await runShotQueue(
        shots,
        signal,
        async ({ shot, prompt }) => {
          if (!isEndpointConfigured(ENDPOINTS.image)) throw Error('请先在 .env 配置图片端点和模型')
          if (!prompt.trim()) throw Error('提示词为空')
          setStatuses((previous) => ({ ...previous, [shot.id]: 'streaming' }))
          setActiveShotId(shot.id)
          streamErrorRef.current = null
          const result = await stream.start(
            { baseUrl: ENDPOINTS.image.baseUrl, apiKey: '' },
            {
              model: ENDPOINTS.image.model.trim(),
              prompt,
              size: shot.size,
              n: 1,
              extra: { response_format: 'b64_json' },
            },
            { connectTimeoutMs: 180_000, idleTimeoutMs: 180_000 },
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
          return prepareImageBlob(blob)
        },
        ({ shot, prompt }, prepared) => {
          const preview = URL.createObjectURL(prepared.blob)
          previewUrls.current.push(preview)
          const result = { prompt, prepared, preview }
          setResults((previous) => ({ ...previous, [shot.id]: result }))
          setStatuses((previous) => ({ ...previous, [shot.id]: 'done' }))
          onResultRef.current(shot, result)
        },
        ({ shot }, cause) => {
          const message = messageOf(cause)
          setStatuses((previous) => ({ ...previous, [shot.id]: 'error' }))
          setErrors((previous) => ({ ...previous, [shot.id]: message }))
          onErrorRef.current?.(shot, message)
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
