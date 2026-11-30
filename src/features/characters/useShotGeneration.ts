import { useEffect, useRef, useState } from 'react'
import { useImageStream } from '@/hooks'
import type { CharacterImportShot, PreparedImage } from '@/lib/characters'
import { ENDPOINTS, isEndpointConfigured } from '@/lib/endpoints'
import { AppError, messageOf } from '@/lib/errors'
import { dataUrlToBlob } from '@/lib/image-data'
import { prepareImageBlob } from '@/lib/image-file'
import { imageToDataUrl } from '@/lib/openai'

export type ShotStatus = 'idle' | 'queued' | 'streaming' | 'done' | 'error'

export interface ShotResult {
  prepared: PreparedImage
  /** object URL，供预览；卸载时统一回收 */
  preview: string
}

interface UseShotGenerationOptions {
  resolvePrompt: (shot: CharacterImportShot) => string
  onResult: (shot: CharacterImportShot, result: ShotResult) => void
  onError?: (shot: CharacterImportShot, message: string) => void
}

export interface UseShotGenerationResult {
  statuses: Record<string, ShotStatus>
  errors: Record<string, string>
  results: Record<string, ShotResult>
  activeShotId: string | null
  isRunning: boolean
  partialUrl: string | null
  generateAll: (shots: CharacterImportShot[]) => Promise<void>
  regenerate: (shot: CharacterImportShot) => Promise<void>
  stop: () => void
}

/** 顺序消费图片流：一次一张，单张失败不影响后续。 */
export function useShotGeneration({
  resolvePrompt,
  onResult,
  onError,
}: UseShotGenerationOptions): UseShotGenerationResult {
  const resolvePromptRef = useRef(resolvePrompt)
  resolvePromptRef.current = resolvePrompt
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

  const mountedRef = useRef(true)
  const runIdRef = useRef(0)
  const runningRef = useRef(false)
  const abortedRef = useRef(false)
  const previewUrlsRef = useRef<string[]>([])

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      runIdRef.current += 1
      for (const url of previewUrlsRef.current) URL.revokeObjectURL(url)
      previewUrlsRef.current = []
    }
  }, [])

  const setStatus = (id: string, status: ShotStatus) => {
    setStatuses((previous) => ({ ...previous, [id]: status }))
  }

  const clearError = (id: string) => {
    setErrors((previous) => {
      if (!(id in previous)) return previous
      const next = { ...previous }
      delete next[id]
      return next
    })
  }

  const fail = (shot: CharacterImportShot, message: string) => {
    if (!mountedRef.current) return
    setStatus(shot.id, 'error')
    setErrors((previous) => ({ ...previous, [shot.id]: message }))
    onErrorRef.current?.(shot, message)
  }

  const runShot = async (shot: CharacterImportShot): Promise<boolean> => {
    const model = ENDPOINTS.image.model.trim()
    if (!isEndpointConfigured(ENDPOINTS.image) || !model) {
      fail(shot, '请先在 .env 配置图片端点和模型')
      return false
    }

    const prompt = resolvePromptRef.current(shot).trim()
    if (!prompt) {
      fail(shot, '提示词为空')
      return false
    }

    clearError(shot.id)
    setStatus(shot.id, 'streaming')
    setActiveShotId(shot.id)
    streamErrorRef.current = null

    const result = await stream.start(
      { baseUrl: ENDPOINTS.image.baseUrl, apiKey: '' },
      {
        model,
        prompt,
        size: shot.size,
        n: 1,
        extra: { response_format: 'b64_json' },
      },
      { connectTimeoutMs: 180_000, idleTimeoutMs: 180_000 },
    )

    if (!mountedRef.current) return false

    if (!result || result.images.length === 0) {
      if (abortedRef.current) {
        setStatus(shot.id, 'idle')
        return false
      }
      fail(shot, streamErrorRef.current ?? '端点没有返回图片')
      return false
    }

    const image = result.images.find((item) => item.b64Json) ?? result.images[0]
    if (!image) {
      fail(shot, '端点没有返回图片')
      return false
    }

    let blob: Blob
    try {
      const url = imageToDataUrl(image)
      if (!url) throw new AppError({ kind: 'unknown', message: '生成结果缺少图片数据' })

      if (url.startsWith('data:')) {
        blob = dataUrlToBlob(url)
      } else {
        const response = await fetch(url)
        if (!response.ok) {
          throw new AppError({ kind: 'network', message: `下载生成图失败（HTTP ${response.status}）` })
        }
        blob = await response.blob()
      }
    } catch (cause) {
      fail(shot, `生成结果无法保存：${messageOf(cause)}。请让端点返回 b64_json`)
      return false
    }

    let prepared: PreparedImage
    try {
      prepared = await prepareImageBlob(blob)
    } catch (cause) {
      fail(shot, messageOf(cause))
      return false
    }

    if (!mountedRef.current) return false

    const preview = URL.createObjectURL(prepared.blob)
    previewUrlsRef.current.push(preview)
    setResults((previous) => ({ ...previous, [shot.id]: { prepared, preview } }))
    setStatus(shot.id, 'done')
    onResultRef.current(shot, { prepared, preview })
    return true
  }

  const generateAll = async (shots: CharacterImportShot[]) => {
    if (runningRef.current || shots.length === 0) return

    abortedRef.current = false
    runningRef.current = true
    setIsRunning(true)
    const runId = ++runIdRef.current
    setErrors({})
    setStatuses((previous) => {
      const next = { ...previous }
      for (const shot of shots) next[shot.id] = 'queued'
      return next
    })

    for (const shot of shots) {
      if (!mountedRef.current || runId !== runIdRef.current || abortedRef.current) break
      await runShot(shot)
    }

    if (!mountedRef.current) return
    runningRef.current = false
    setIsRunning(false)
    setActiveShotId(null)
  }

  const regenerate = async (shot: CharacterImportShot) => {
    if (runningRef.current) return

    abortedRef.current = false
    runningRef.current = true
    setIsRunning(true)
    const runId = ++runIdRef.current

    await runShot(shot)

    if (!mountedRef.current || runId !== runIdRef.current) return
    runningRef.current = false
    setIsRunning(false)
    setActiveShotId(null)
  }

  const stop = () => {
    abortedRef.current = true
    runIdRef.current += 1
    runningRef.current = false
    stream.stop()
    setActiveShotId(null)
    setIsRunning(false)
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
    regenerate,
    stop,
  }
}
