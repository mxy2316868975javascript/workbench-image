import { useCallback, useEffect, useRef, useState } from 'react'
import { AppError } from '@/lib/errors'
import type { GeneratedImage, ImageRequest, ImageResult, ImageUsage, OpenAIEndpoint, StreamOptions } from '@/lib/openai'
import { imageToDataUrl, streamImage } from '@/lib/openai'

export interface ImageStreamFrame {
  index: number
  /** 可直接放进 img.src 的 data URL（端点只给 url 时就是原地址） */
  url: string
}

export interface UseImageStreamOptions {
  onFinish?: (result: ImageResult) => void
  onError?: (error: unknown) => void
}

export interface UseImageStreamResult {
  partials: ImageStreamFrame[]
  isStreaming: boolean
  start: (
    endpoint: OpenAIEndpoint,
    request: ImageRequest,
    options?: Omit<StreamOptions, 'signal'>,
  ) => Promise<ImageResult | null>
  reset: () => void
}

function isAborted(error: unknown): boolean {
  return error instanceof AppError && error.kind === 'aborted'
}

/** 消费图片流：partial 进入预览列表，completed 进入返回结果。 */
export function useImageStream(options: UseImageStreamOptions = {}): UseImageStreamResult {
  const optionsRef = useRef(options)
  optionsRef.current = options

  const [partials, setPartials] = useState<ImageStreamFrame[]>([])
  const [streaming, setStreaming] = useState(false)
  const controllerRef = useRef<AbortController | null>(null)
  const runIdRef = useRef(0)
  const mountedRef = useRef(true)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      controllerRef.current?.abort()
    }
  }, [])

  const start = useCallback(
    async (
      endpoint: OpenAIEndpoint,
      request: ImageRequest,
      streamOptions?: Omit<StreamOptions, 'signal'>,
    ): Promise<ImageResult | null> => {
      controllerRef.current?.abort()
      const controller = new AbortController()
      controllerRef.current = controller
      const runId = ++runIdRef.current

      setPartials([])
      setStreaming(true)

      const completed: GeneratedImage[] = []
      let usage: ImageUsage | null = null

      try {
        for await (const event of streamImage(endpoint, request, { ...streamOptions, signal: controller.signal })) {
          if (runId !== runIdRef.current) return null

          if (event.type === 'partial') {
            const url = imageToDataUrl(event.image)
            if (!url || !mountedRef.current) continue
            setPartials((previous) => {
              const next = previous.filter((frame) => frame.index !== event.index)
              next.push({ index: event.index, url })
              next.sort((a, b) => a.index - b.index)
              return next
            })
          } else if (event.type === 'completed') {
            completed.push(event.image)
            if (event.usage) usage = event.usage
          }
        }

        if (runId !== runIdRef.current) return null

        const result: ImageResult = { images: completed, usage }
        if (mountedRef.current) setStreaming(false)
        try {
          optionsRef.current.onFinish?.(result)
        } catch {
          // 回调异常不应把成功的请求改判为失败
        }
        return result
      } catch (error) {
        if (runId !== runIdRef.current) return null

        if (mountedRef.current) setStreaming(false)
        if (isAborted(error)) return null

        try {
          optionsRef.current.onError?.(error)
        } catch {
          // 回调异常不再向外抛
        }
        return null
      } finally {
        if (controllerRef.current === controller) controllerRef.current = null
      }
    },
    [],
  )

  const reset = useCallback(() => {
    runIdRef.current += 1
    controllerRef.current?.abort()
    controllerRef.current = null
    setPartials([])
    setStreaming(false)
  }, [])

  return { partials, isStreaming: streaming, start, reset }
}
