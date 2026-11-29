import { sseEvents } from './sse'
import { LlmHttpError, readApiErrorDetail, summarizeHtmlError } from './llm'
import { formatEndpoint, previewContent, startOperation, type OperationTrace, type OperationTracer } from './operation-log'
import type { UsageInfo } from './types'

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant'
  content: unknown
}

export interface ChatRequestOptions {
  baseUrl: string
  apiKey: string
  model: string
  messages: ChatMessage[]
  temperature?: number
  maxTokens: number
  signal?: AbortSignal
  /** 调用方传入时由调用方负责 finish/fail；缺省时请求层自动建 operation */
  trace?: OperationTrace
}

export interface ChatChoice {
  finishReason?: string
  content?: unknown
  usage?: UsageInfo
}

function endpointOf(baseUrl: string): string {
  const base = baseUrl.trim().replace(/\/+$/, '')
  if (!base) throw new Error('还没有配置文本端点')
  return `${base}/chat/completions`
}

export function contentToText(content: unknown): string {
  if (typeof content === 'string') return content
  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (typeof part === 'string') return part
        if (part && typeof part === 'object' && typeof (part as { text?: unknown }).text === 'string') {
          return (part as { text: string }).text
        }
        return ''
      })
      .join('\n')
  }
  return ''
}

function requestBody(options: ChatRequestOptions, stream: boolean) {
  return JSON.stringify({
    model: options.model,
    messages: options.messages,
    temperature: options.temperature,
    max_tokens: options.maxTokens,
    stream,
  })
}

function parseUsage(raw: unknown): UsageInfo | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const record = raw as Record<string, unknown>
  const input = typeof record.input_tokens === 'number' ? record.input_tokens : record.prompt_tokens
  const output = typeof record.output_tokens === 'number' ? record.output_tokens : record.completion_tokens
  const total = typeof record.total_tokens === 'number' ? record.total_tokens : undefined
  if (typeof total !== 'number' && typeof output !== 'number') return undefined
  return {
    input_tokens: typeof input === 'number' ? input : 0,
    output_tokens: typeof output === 'number' ? output : 0,
    total_tokens: typeof total === 'number' ? total : (typeof input === 'number' ? input : 0) + (typeof output === 'number' ? output : 0),
  }
}

function userPreview(messages: ChatMessage[]): string | undefined {
  const user = [...messages].reverse().find((message) => message.role === 'user')
  return previewContent(user?.content ?? messages[messages.length - 1]?.content)
}

function resolveTrace(
  options: ChatRequestOptions,
  streaming: boolean,
): { trace: OperationTrace; owner: OperationTracer | null } {
  if (options.trace) return { trace: options.trace, owner: null }
  const owner = startOperation({
    groupId: 'auto:chat',
    groupTitle: '未标注来源的文本请求',
    workspace: 'system',
    kind: 'text.chat',
    title: options.model || '文本请求',
    model: options.model,
    endpoint: formatEndpoint(options.baseUrl, '/chat/completions'),
    transport: 'chat',
    streaming,
    request: {
      preview: userPreview(options.messages),
      messages: options.messages.length,
      maxTokens: options.maxTokens,
      ...(options.temperature !== undefined ? { temperature: options.temperature } : {}),
    },
  })
  return { trace: owner, owner }
}

export async function requestChatJson(options: ChatRequestOptions): Promise<ChatChoice> {
  if (!options.model.trim()) throw new Error('还没有配置文本模型')
  const endpoint = endpointOf(options.baseUrl)
  const { trace, owner } = resolveTrace(options, false)
  const startedAt = Date.now()
  try {
    trace.event('info', 'request', '请求 chat/completions', {
      model: options.model,
      messages: options.messages.length,
      maxTokens: options.maxTokens,
      ...(options.temperature !== undefined ? { temperature: options.temperature } : {}),
      stream: false,
    })
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${options.apiKey}`,
        'Content-Type': 'application/json',
      },
      signal: options.signal,
      body: requestBody(options, false),
    })
    trace.event('debug', 'http', `HTTP ${response.status}`, {
      httpStatus: response.status,
      durationMs: Date.now() - startedAt,
    })
    if (!response.ok) throw new LlmHttpError(response.status, await readApiErrorDetail(response))
    // 2xx + HTML 通常是代理拦截页；直接解析 JSON 只会报 SyntaxError，用户看不懂
    const contentType = response.headers.get('content-type') ?? ''
    if (/text\/html/i.test(contentType)) {
      throw new Error(`端点返回 HTML 页面而不是 JSON（HTTP ${response.status}），通常是代理或网关错误页`)
    }
    const json = (await response.json()) as {
      choices?: Array<{ finish_reason?: string; message?: { content?: unknown } }>
      usage?: unknown
    }
    const choice = json.choices?.[0]
    const usage = parseUsage(json.usage)
    const content = choice?.message?.content
    const contentChars = contentToText(content).length
    const finishReason = choice?.finish_reason
    trace.result({
      contentChars,
      ...(usage ? { usage } : {}),
      ...(finishReason ? { finishReason } : {}),
    })
    owner?.finish({ contentChars, ...(usage ? { usage } : {}), ...(finishReason ? { finishReason } : {}) })
    return {
      finishReason,
      content,
      ...(usage ? { usage } : {}),
    }
  } catch (err) {
    owner?.fail(err)
    throw err
  }
}

export interface ChatStreamEvent {
  finishReason?: string
  content?: string
  reasoning?: string
  usage?: UsageInfo
}

interface ChatStreamPayload {
  error?: { message?: string }
  usage?: unknown
  choices?: Array<{
    finish_reason?: string
    message?: { content?: unknown }
    delta?: { content?: unknown; reasoning_content?: unknown }
  }>
}

function tryParseJson(text: string): ChatStreamPayload | null {
  try {
    return JSON.parse(text) as ChatStreamPayload
  } catch {
    return null
  }
}

/** 没有 content-type 的 SSE 响应先读成文本，再转回流交给统一解析器 */
function textToStream(text: string): ReadableStream<Uint8Array> {
  const bytes = new TextEncoder().encode(text)
  return new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(bytes)
      controller.close()
    },
  })
}

export async function* streamChat(options: ChatRequestOptions): AsyncGenerator<ChatStreamEvent> {
  if (!options.model.trim()) throw new Error('还没有配置文本模型')
  const endpoint = endpointOf(options.baseUrl)
  const { trace, owner } = resolveTrace(options, true)
  const startedAt = Date.now()
  let settled = false
  let contentChars = 0
  let reasoningChars = 0
  let chunkCount = 0
  let firstChunkAt: number | undefined
  let lastProgressAt = startedAt
  let finishReason: string | undefined
  let usage: UsageInfo | undefined

  try {
    trace.event('info', 'request', '请求 chat/completions（流式）', {
      model: options.model,
      messages: options.messages.length,
      maxTokens: options.maxTokens,
      ...(options.temperature !== undefined ? { temperature: options.temperature } : {}),
      stream: true,
    })
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${options.apiKey}`,
        'Content-Type': 'application/json',
      },
      signal: options.signal,
      body: requestBody(options, true),
    })
    trace.event('debug', 'http', `HTTP ${response.status}`, {
      httpStatus: response.status,
      durationMs: Date.now() - startedAt,
    })
    if (!response.ok) throw new LlmHttpError(response.status, await readApiErrorDetail(response))
    const contentType = response.headers.get('content-type') ?? ''
    let body: ReadableStream<Uint8Array> | null = response.body

    // 部分中转忽略 stream:true，直接返回完整 JSON；按单事件处理，避免把空流当成成功
    if (!/text\/event-stream/i.test(contentType)) {
      const raw = await response.text()
      const single = tryParseJson(raw)
      if (single) {
        if (single.error) throw new Error(single.error.message ?? '端点返回错误')
        const parsedUsage = parseUsage(single.usage)
        if (parsedUsage) usage = parsedUsage
        const choice = single.choices?.[0]
        if (choice?.finish_reason) finishReason = choice.finish_reason
        const text = contentToText(choice?.message?.content)
        if (text) {
          contentChars = text.length
          firstChunkAt = Date.now()
        }
        trace.event('debug', 'stream.fallback', '端点未按 SSE 返回，已按完整 JSON 处理', {
          durationMs: Date.now() - startedAt,
        })
        yield { finishReason, content: text, ...(parsedUsage ? { usage: parsedUsage } : {}) }
        trace.result({
          contentChars,
          ...(finishReason ? { finishReason } : {}),
          ...(parsedUsage ? { usage: parsedUsage } : {}),
          ...(firstChunkAt !== undefined ? { ttfbMs: firstChunkAt - startedAt } : {}),
        })
        if (owner) {
          settled = true
          owner.finish({
            contentChars,
            ...(finishReason ? { finishReason } : {}),
            ...(parsedUsage ? { usage: parsedUsage } : {}),
            ...(firstChunkAt !== undefined ? { ttfbMs: firstChunkAt - startedAt } : {}),
          })
        }
        return
      }
      // 少数中转不发 content-type，但正文仍是 SSE；转成流继续解析
      if (/^\s*data:/m.test(raw)) {
        body = textToStream(raw)
      } else {
        const looksHtml = /^\s*(?:<!doctype\s+html|<html[\s>])/i.test(raw) || /text\/html/i.test(contentType)
        throw new Error(
          looksHtml
            ? summarizeHtmlError(raw, response.status, response.statusText)
            : `端点返回了非 SSE 内容：${raw.replace(/\s+/g, ' ').trim().slice(0, 200) || '（空）'}`,
        )
      }
    }
    if (!body) throw new Error('端点未返回流式响应体')
    trace.event('debug', 'stream.open', '流式连接已建立')

    for await (const event of sseEvents(body)) {
      if (event.data === '[DONE]') break
      if (!event.data) continue
      let json: ChatStreamPayload
      try {
        json = JSON.parse(event.data)
      } catch {
        continue
      }
      if (json.error) throw new Error(json.error.message ?? '端点返回错误')
      const parsedUsage = parseUsage(json.usage)
      if (parsedUsage) usage = parsedUsage
      const choice = json.choices?.[0]
      if (choice?.finish_reason) finishReason = choice.finish_reason
      const content = typeof choice?.delta?.content === 'string' ? choice.delta.content : undefined
      const reasoning = typeof choice?.delta?.reasoning_content === 'string' ? choice.delta.reasoning_content : undefined
      if ((content || reasoning) && firstChunkAt === undefined) {
        firstChunkAt = Date.now()
        trace.event('info', 'stream.first-token', '收到首个流式片段', {
          ttfbMs: firstChunkAt - startedAt,
          ...(reasoning ? { kind: 'reasoning' } : {}),
        })
      }
      if (content) contentChars += content.length
      if (reasoning) reasoningChars += reasoning.length
      chunkCount++
      const now = Date.now()
      if (now - lastProgressAt >= 1000) {
        lastProgressAt = now
        trace.event('debug', 'stream.progress', '流式输出中', {
          contentChars,
          reasoningChars,
          chunks: chunkCount,
        })
      }
      yield {
        finishReason: choice?.finish_reason,
        content,
        reasoning,
        ...(parsedUsage ? { usage: parsedUsage } : {}),
      }
    }

    trace.result({
      contentChars,
      ...(finishReason ? { finishReason } : {}),
      ...(usage ? { usage } : {}),
      ...(firstChunkAt !== undefined ? { ttfbMs: firstChunkAt - startedAt } : {}),
    })
    if (owner) {
      settled = true
      owner.finish({
        contentChars,
        ...(finishReason ? { finishReason } : {}),
        ...(usage ? { usage } : {}),
        ...(firstChunkAt !== undefined ? { ttfbMs: firstChunkAt - startedAt } : {}),
      })
    }
  } catch (err) {
    settled = true
    owner?.fail(err)
    throw err
  } finally {
    if (owner && !settled) owner.cancel('流式请求被提前结束')
  }
}
