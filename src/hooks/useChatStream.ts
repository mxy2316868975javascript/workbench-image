import { useCallback, useEffect, useRef, useState } from 'react'
import { AppError, messageOf } from '@/lib/errors'
import type { ChatRequest, ChatResult, OpenAIEndpoint, StreamOptions, Usage } from '@/lib/openai'
import { streamChat } from '@/lib/openai'

export type ChatStreamStatus = 'idle' | 'streaming' | 'done' | 'error' | 'aborted'

export interface UseChatStreamOptions {
  onFinish?: (result: ChatResult) => void
  onError?: (error: unknown) => void
}

export interface ChatStreamState {
  content: string
  reasoning: string
  status: ChatStreamStatus
  error: string | null
  usage: Usage | null
  finishReason: string | null
}

export interface UseChatStreamResult extends ChatStreamState {
  isStreaming: boolean
  start: (
    endpoint: OpenAIEndpoint,
    request: ChatRequest,
    options?: Omit<StreamOptions, 'signal'>,
  ) => Promise<ChatResult | null>
  stop: () => void
  reset: () => void
}

function createInitialState(): ChatStreamState {
  return {
    content: '',
    reasoning: '',
    status: 'idle',
    error: null,
    usage: null,
    finishReason: null,
  }
}

function isAborted(error: unknown): boolean {
  return error instanceof AppError && error.kind === 'aborted'
}

/** 逐段消费 chat 流；取消与超时只改状态，不抛出给组件。 */
export function useChatStream(options: UseChatStreamOptions = {}): UseChatStreamResult {
  const optionsRef = useRef(options)
  optionsRef.current = options

  const [state, setState] = useState<ChatStreamState>(createInitialState)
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
      request: ChatRequest,
      streamOptions?: Omit<StreamOptions, 'signal'>,
    ): Promise<ChatResult | null> => {
      // 新请求直接顶掉旧请求，旧请求的迟到事件由 runId 丢弃
      controllerRef.current?.abort()
      const controller = new AbortController()
      controllerRef.current = controller
      const runId = ++runIdRef.current

      setState({ ...createInitialState(), status: 'streaming' })

      let content = ''
      let reasoning = ''
      let usage: Usage | null = null
      let finishReason: string | null = null

      try {
        for await (const event of streamChat(endpoint, request, { ...streamOptions, signal: controller.signal })) {
          if (runId !== runIdRef.current) return null

          if (event.type === 'content') {
            content += event.delta
            if (mountedRef.current) setState((prev) => ({ ...prev, content }))
          } else if (event.type === 'reasoning') {
            reasoning += event.delta
            if (mountedRef.current) setState((prev) => ({ ...prev, reasoning }))
          } else if (event.type === 'usage') {
            usage = event.usage
            if (mountedRef.current) setState((prev) => ({ ...prev, usage }))
          } else if (event.type === 'finish') {
            finishReason = event.reason
            if (mountedRef.current) setState((prev) => ({ ...prev, finishReason: event.reason }))
          }
        }

        if (runId !== runIdRef.current) return null

        const result: ChatResult = { content, reasoning, usage, finishReason }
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
