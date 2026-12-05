/** 统一 JSON 请求：预算阶梯重试、reasoning 兜底、截断诊断。 */

import { AppError } from '../errors.ts'
import { type ChatRequest, type ChatResult, chatText, type OpenAIEndpoint, type StreamOptions } from './index.ts'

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

function isTruncated(reason: string | null): boolean {
  return reason === 'length' || reason === 'max_tokens'
}

function diagnostics(result: ChatResult, attempts: number): AppError {
  const finish = result.finishReason ?? 'unknown'
  const reasoningTokens = result.usage?.reasoningTokens ?? 0
  const reasoningChars = result.reasoning.trim().length
  const message = result.content.trim()
    ? `模型返回的内容不是可解析的 JSON；finish=${finish}，reasoning=${reasoningTokens} tok`
    : reasoningChars > 0
      ? `模型只返回了思考内容（${reasoningChars} 字），正文为空；finish=${finish}，reasoning=${reasoningTokens} tok`
      : `模型没有返回内容；finish=${finish}，reasoning=${reasoningTokens} tok`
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

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    attempts = attempt
    const maxTokens = attempt === 1 ? base : Math.min(max, Math.ceil(base * 1.5))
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
        // 默认非流式；长输出请显式传 stream: true，否则响应头要等整段生成完才返回，容易撞连接超时。
        stream: request.stream ?? false,
        includeUsage: request.stream === true ? true : request.includeUsage,
      },
      { ...options, logLabel: options.logLabel },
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

    // 正文存在但格式不对，或正文为空，都值得再给一次更大预算。
    if (attempt < MAX_ATTEMPTS && !isTruncated(result.finishReason) && !content && !result.reasoning.trim()) {
    }
  }

  if (lastParseError && last?.content.trim()) throw lastParseError
  throw diagnostics(last ?? { content: '', reasoning: '', usage: null, finishReason: null }, attempts)
}
