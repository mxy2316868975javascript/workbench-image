import { useCallback, useEffect, useRef, useState } from 'react'
import { AppError, messageOf } from '@/lib/errors'
import type { GeneratedImage, ImageRequest, ImageResult, ImageUsage, OpenAIEndpoint, StreamOptions } from '@/lib/openai'
import { imageToDataUrl, streamImage } from '@/lib/openai'

export type ImageStreamStatus = 'idle' | 'streaming' | 'done' | 'error' | 'aborted'

export interface ImageStreamFrame {
  index: number
  /** 可直接放进 img.src 的 data URL（端点只给 url 时就是原地址） */
  url: string
}

export interface ImageStreamImage {
  url: string
  b64Json: string | null
}

export interface ImageStreamState {
  partials: ImageStreamFrame[]
  images: ImageStreamImage[]
  status: ImageStreamStatus
  error: string | null
  usage: ImageUsage | null
}

export interface UseImageStreamOptions {
  onFinish?: (result: ImageResult) => void
  onError?: (error: unknown) => void
}

export interface UseImageStreamResult extends ImageStreamState {
  isStreaming: boolean
  start: (
    endpoint: OpenAIEndpoint,
    request: ImageRequest,
    options?: Omit<StreamOptions, 'signal'>,
  ) => Promise<ImageResult | null>
  stop: () => void
  reset: () => void
}

function createInitialState(): ImageStreamState {
  return {
    partials: [],
    images: [],
    status: 'idle',
    error: null,
    usage: null,
  }
}

function isAborted(error: unknown): boolean {
  return error instanceof AppError && error.kind === 'aborted'
}

/** 消费图片流：partial 进入预览列表，completed 进入最终结果。 */
export function useImageStream(options: UseImageStreamOptions = {}): UseImageStreamResult {
  const optionsRef = useRef(options)
  optionsRef.current = options

  const [state, setState] = useState<ImageStreamState>(createInitialState)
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

      setState({ ...createInitialState(), status: 'streaming' })

      const completed: GeneratedImage[] = []
      let usage: ImageUsage | null = null

      try {
        for await (const event of streamImage(endpoint, request, { ...streamOptions, signal: controller.signal })) {
          if (runId !== runIdRef.current) return null

          if (event.type === 'partial') {
            const url = imageToDataUrl(event.image)
            if (!url || !mountedRef.current) continue
            setState((prev) => {
              const partials = prev.partials.filter((frame) => frame.index !== event.index)
              partials.push({ index: event.index, url })
              partials.sort((a, b) => a.index - b.index)
              return { ...prev, partials }
            })
          } else if (event.type === 'completed') {
            completed.push(event.image)
            if (event.usage) usage = event.usage
            const url = imageToDataUrl(event.image)
            if (!url || !mountedRef.current) continue
            setState((prev) => ({
              ...prev,
              images: [...prev.images, { url, b64Json: event.image.b64Json }],
              usage: event.usage ?? prev.usage,
            }))
          }
        }

        if (runId !== runIdRef.current) return null

        const result: ImageResult = { images: completed, usage }
        if (mountedRef.current) setState((prev) => ({ ...prev, status: 'done' }))
        try {
          optionsRef.current.onFinish?.(result)
        } catch {
          // 回调异常不应把成功的请求改判为失败
        }
        return result
      } catch (error) {
        if (runId !== runIdRef.current) return null

        if (isAborted(error)) {
          if (mountedRef.current) setState((prev) => ({ ...prev, status: 'aborted' }))
          return null
        }

        if (mountedRef.current) {
          setState((prev) => ({ ...prev, status: 'error', error: messageOf(error) }))
        }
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

  const stop = useCallback(() => {
    controllerRef.current?.abort()
  }, [])

  const reset = useCallback(() => {
    runIdRef.current += 1
    controllerRef.current?.abort()
    controllerRef.current = null
    setState(createInitialState())
  }, [])

  return {
    ...state,
    isStreaming: state.status === 'streaming',
    start,
    stop,
    reset,
  }
}
