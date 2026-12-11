/** 统一 JSON 请求：预算阶梯重试、reasoning 兜底、截断诊断。 */

import { AppError, messageOf } from '../errors.ts'
import { type ChatRequest, type ChatResult, chatText, type OpenAIEndpoint, type StreamOptions } from './index.ts'
import { jsonAttemptPlans } from './jsonRetry.ts'

export interface ChatJsonProgress {
  phase: 'first_token' | 'streaming'
  contentChars: number
  reasoningChars: number
  elapsedMs: number
}

export interface ChatJsonOptions<T> extends StreamOptions {
  /** 第一次请求的 max_tokens */
  baseMaxTokens: number
  /** 重试上限，默认 8000 */
  maxMaxTokens?: number
  /** 第二次请求追加的提示，默认“只输出 JSON” */
  retryPrompt?: string
  parse: (raw: string) => T
  /** 测试注入；默认 chatText */
  chat?: typeof chatText
  /** 流式进度：首 token、已接收字符数、耗时。用于驱动真实进度条。 */
  onProgress?: (progress: ChatJsonProgress) => void
}

export interface ChatJsonResult<T> {
  data: T
  raw: string
  reasoning: string
  usage: ChatResult['usage']
  finishReason: string | null
  attempts: number
}

const DEFAULT_MAX_TOKENS = 8000
const MAX_ATTEMPTS = 2

function diagnostics(result: ChatResult, attempts: number, label?: string): AppError {
  const finish = result.finishReason ?? 'unknown'
  const reasoningTokens = result.usage?.reasoningTokens ?? 0
  const reasoningChars = result.reasoning.trim().length
  const prefix = label?.trim() ? `${label.trim()}：` : ''
  const message = result.content.trim()
    ? `${prefix}模型返回的内容不是可解析的 JSON；finish=${finish}，reasoning=${reasoningTokens} tok`
    : reasoningChars > 0
      ? `${prefix}模型只返回了思考内容（${reasoningChars} 字），正文为空；finish=${finish}，reasoning=${reasoningTokens} tok`
      : `${prefix}模型没有返回内容；finish=${finish}，reasoning=${reasoningTokens} tok`
  return new AppError({
    kind: 'validation',
    message,
    detail: `${attempts} 次尝试；reasoning 末尾：${result.reasoning.slice(-400)}`,
  })
}

export async function chatJson<T>(
  endpoint: OpenAIEndpoint,
  request: ChatRequest,
  options: ChatJsonOptions<T>,
): Promise<ChatJsonResult<T>> {
  const base = Math.max(1, options.baseMaxTokens)
  const max = Math.max(base, options.maxMaxTokens ?? DEFAULT_MAX_TOKENS)
  const chat = options.chat ?? chatText
  let last: ChatResult | null = null
  let lastParseError: unknown = null
  let attempts = 0
  const plans = jsonAttemptPlans({ base, max, attempts: MAX_ATTEMPTS, extra: request.extra })
  const startedAt = Date.now()
  let contentChars = 0
  let reasoningChars = 0
  let firstDelta = false

  const onDelta = options.onProgress
    ? (delta: { content?: string; reasoning?: string }) => {
        if (delta.content) contentChars += delta.content.length
        if (delta.reasoning) reasoningChars += delta.reasoning.length
        const phase = firstDelta ? 'streaming' : 'first_token'
        firstDelta = true
        options.onProgress?.({
          phase,
          contentChars,
          reasoningChars,
          elapsedMs: Date.now() - startedAt,
        })
      }
    : undefined

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    attempts = attempt
    const plan = plans[attempt - 1]
    const maxTokens = plan?.maxTokens ?? base
    const extra = plan?.extra
    const messages =
      attempt === 1
        ? request.messages
        : [
            ...request.messages,
            {
              role: 'user' as const,
              content: options.retryPrompt ?? '只输出 JSON，不要解释，不要分析。',
            },
          ]
    const result = await chat(
      endpoint,
      {
        ...request,
        messages,
        maxTokens,
        extra,
        // 默认非流式；长输出请显式传 stream: true，否则响应头要等整段生成完才返回，容易撞连接超时。
        stream: request.stream ?? false,
        includeUsage: request.stream === true ? true : request.includeUsage,
      },
      { ...options, onDelta, logLabel: options.logLabel },
    )
    last = result

    const content = result.content.trim()
    if (content) {
      try {
        return {
          data: options.parse(content),
          raw: content,
          reasoning: result.reasoning,
          usage: result.usage,
          finishReason: result.finishReason,
          attempts,
        }
      } catch (error) {
        lastParseError = error
      }
    }

    // 正文为空或不可解析时，尝试从 reasoning_content 里捞 JSON。
    if (result.reasoning.trim()) {
      try {
        return {
          data: options.parse(result.reasoning),
          raw: result.reasoning,
          reasoning: result.reasoning,
          usage: result.usage,
          finishReason: result.finishReason,
          attempts,
        }
      } catch {
        // 继续按预算阶梯重试。
      }
    }
  }

  if (lastParseError && last?.content.trim()) {
    const detail = lastParseError instanceof AppError ? lastParseError.detail : ''
    throw new AppError({
      kind: 'validation',
      message: messageOf(lastParseError),
      detail: `${detail ?? ''}\nfinish=${last.finishReason ?? 'unknown'}，raw=${last.content.slice(0, 300)}`,
      cause: lastParseError,
    })
  }
  throw diagnostics(last ?? { content: '', reasoning: '', usage: null, finishReason: null }, attempts, options.logLabel)
}
