import { AppError } from '../errors'
import { recordActivity } from '../model-activity'
import { parseSSE, textToChunks } from './sse'
import { postEventStream, readAllText } from './transport'
import type {
  ChatMessage,
  ChatRequest,
  ChatResult,
  ChatStreamEvent,
  OpenAIEndpoint,
  StreamOptions,
  Usage,
} from './types'
import { isRecord, parseJson, readPayloadError, readString, toNumber } from './wire'

interface WireChatChoice {
  delta?: unknown
  message?: unknown
  finish_reason?: unknown
}

function contentToText(value: unknown): string {
  if (typeof value === 'string') return value
  if (!Array.isArray(value)) return ''
  return value
    .map((part) => {
      if (typeof part === 'string') return part
      if (isRecord(part) && typeof part.text === 'string') return part.text
      return ''
    })
    .join('')
}

function toWireMessage(message: ChatMessage): Record<string, unknown> {
  const wire: Record<string, unknown> = { role: message.role, content: message.content }
  if (message.name) wire.name = message.name
  if (message.toolCallId) wire.tool_call_id = message.toolCallId
  return wire
}

function buildBody(request: ChatRequest): Record<string, unknown> {
  const body: Record<string, unknown> = {
    model: request.model,
    messages: request.messages.map(toWireMessage),
    stream: request.stream ?? true,
  }
  if (request.temperature !== undefined) body.temperature = request.temperature
  if (request.topP !== undefined) body.top_p = request.topP
  if (request.maxTokens !== undefined) body.max_tokens = request.maxTokens
  if (request.stop !== undefined) body.stop = request.stop
  if (request.includeUsage) body.stream_options = { include_usage: true }
  return { ...body, ...request.extra }
}

function toUsage(raw: unknown): Usage | null {
  if (!isRecord(raw)) return null
  const prompt = toNumber(raw.prompt_tokens ?? raw.input_tokens)
  const completion = toNumber(raw.completion_tokens ?? raw.output_tokens)
  const total = toNumber(raw.total_tokens)
  if (prompt === null && completion === null && total === null) return null

  const details = isRecord(raw.completion_tokens_details)
    ? raw.completion_tokens_details
    : isRecord(raw.output_tokens_details)
      ? raw.output_tokens_details
      : null
  const reasoning = details ? toNumber(details.reasoning_tokens) : null
  const promptTokens = prompt ?? 0
  const completionTokens = completion ?? 0
  return {
    promptTokens,
    completionTokens,
    reasoningTokens: reasoning ?? 0,
    totalTokens: total ?? promptTokens + completionTokens,
  }
}

/** 返回 true 表示这是完整 message（非流式兜底），调用方可以结束。 */
function* emitPayload(payload: unknown): Generator<ChatStreamEvent, boolean> {
  if (!isRecord(payload)) return false

  const choices = Array.isArray(payload.choices) ? payload.choices : []
  const rawChoice = choices[0]
  const choice = isRecord(rawChoice) ? (rawChoice as WireChatChoice) : null

  let completed = false
  if (choice) {
    const delta = isRecord(choice.delta) ? choice.delta : null
    if (delta) {
      const reasoning = readString(delta.reasoning_content) ?? readString(delta.reasoning)
      if (reasoning) yield { type: 'reasoning', delta: reasoning }
      const content = readString(delta.content)
      if (content) yield { type: 'content', delta: content }
    } else {
      const message = isRecord(choice.message) ? choice.message : null
      if (message) {
        completed = true
        const reasoning = readString(message.reasoning_content) ?? readString(message.reasoning)
        if (reasoning) yield { type: 'reasoning', delta: reasoning }
        const content = contentToText(message.content)
        if (content) yield { type: 'content', delta: content }
      }
    }

    const finishReason = readString(choice.finish_reason)
    if (finishReason) yield { type: 'finish', reason: finishReason }
  }

  const usage = toUsage(payload.usage)
  if (usage) yield { type: 'usage', usage }

  return completed
}

/**
 * 流式 chat completions，外面套一层日志打点。
 * 打在这里而不是 hooks：生图页的脚本层直接调 chatText，绕过了 hooks。
 */
export async function* streamChat(
  endpoint: OpenAIEndpoint,
  request: ChatRequest,
  options: StreamOptions = {},
): AsyncGenerator<ChatStreamEvent> {
  if (!request.model.trim()) {
    throw new AppError({ kind: 'validation', message: '请先填写模型名称' })
  }

  const startedAt = Date.now()
  const base = { kind: 'chat' as const, model: request.model, label: options.logLabel }
  recordActivity({ ...base, phase: 'start' })

  let outcome: 'done' | 'error' | 'aborted' = 'done'
  let failure: unknown = null
  let firstToken = false
  let chars = 0
  let reasoningChars = 0
  let usage: Usage | null = null
  let finishReason: string | null = null

  try {
    for await (const event of streamChatCore(endpoint, request, options)) {
      if (event.type === 'content') {
        chars += event.delta.length
        if (!firstToken && event.delta.length > 0) {
          firstToken = true
          recordActivity({ ...base, phase: 'first-token', elapsedMs: Date.now() - startedAt })
        }
      }
      if (event.type === 'reasoning') reasoningChars += event.delta.length
      if (event.type === 'usage') usage = event.usage
      if (event.type === 'finish') finishReason = event.reason
      yield event
    }
  } catch (error) {
    outcome = error instanceof AppError && error.kind === 'aborted' ? 'aborted' : 'error'
    failure = error
    throw error
  } finally {
    const elapsedMs = Date.now() - startedAt
    if (outcome === 'error') {
      const appError = failure instanceof AppError ? failure : null
      recordActivity({
        ...base,
        phase: 'error',
        elapsedMs,
        status: appError?.status,
        message: failure instanceof Error ? failure.message : String(failure),
        reasoningChars,
        finishReason,
      })
    } else if (outcome === 'aborted') {
      recordActivity({ ...base, phase: 'aborted', elapsedMs, reasoningChars, finishReason })
    } else {
      recordActivity({
        ...base,
        phase: 'done',
        elapsedMs,
        chars,
        reasoningChars,
        finishReason,
        usage: usage
          ? {
              promptTokens: usage.promptTokens,
              completionTokens: usage.completionTokens,
              reasoningTokens: usage.reasoningTokens,
              totalTokens: usage.totalTokens,
            }
          : undefined,
      })
    }
  }
}

/**
 * 流式 chat completions。
 * 兼容：标准 SSE、`event: error`、`data: [DONE]`、非 SSE 的整段 JSON，
 * 以及漏标 content-type 但正文仍是 SSE 的中转。
 */
async function* streamChatCore(
  endpoint: OpenAIEndpoint,
  request: ChatRequest,
  options: StreamOptions = {},
): AsyncGenerator<ChatStreamEvent> {
  if (!request.model.trim()) {
    throw new AppError({ kind: 'validation', message: '请先填写模型名称' })
  }

  const opened = await postEventStream(
    endpoint,
    '/chat/completions',
    buildBody(request),
    request.stream === false ? { ...options, headers: { Accept: 'application/json' } } : options,
  )
  let source: AsyncIterable<Uint8Array>

  if (opened.contentType.includes('text/event-stream')) {
    source = opened.chunks
  } else {
    const raw = await readAllText(opened.chunks)
    const single = parseJson(raw)
    if (isRecord(single)) {
      const errorText = readPayloadError(single)
      if (errorText) throw new AppError({ kind: 'http', message: errorText })
      if (!Array.isArray(single.choices) || single.choices.length === 0) {
        throw new AppError({
          kind: 'http',
          message: '端点返回的响应缺少 choices',
          detail: raw.replace(/\s+/g, ' ').trim().slice(0, 300) || undefined,
        })
      }
      yield* emitPayload(single)
      yield { type: 'done' }
      return
    }

    // 少数中转不发 content-type，但正文仍是 SSE
    if (/^\s*data:/m.test(raw)) {
      source = textToChunks(raw)
    } else {
      const detail = raw.replace(/\s+/g, ' ').trim().slice(0, 300)
      throw new AppError({
        kind: 'http',
        message: '端点返回的不是合法 JSON，可能是网关错误页或地址不对',
        detail: detail || undefined,
      })
    }
  }

  for await (const message of parseSSE(source)) {
    const data = message.data.trim()
    if (!data) continue
    if (data === '[DONE]') break

    const payload = parseJson(data)
    if (!payload) {
      if (message.event === 'error') {
        throw new AppError({ kind: 'http', message: data.slice(0, 200) })
      }
      continue
    }

    const errorText = readPayloadError(payload, message.event)
    if (errorText) throw new AppError({ kind: 'http', message: errorText })

    const completed = yield* emitPayload(payload)
    if (completed) break
  }

  yield { type: 'done' }
}

/** 只要结果、不要逐段渲染时用这个。 */
export async function chatText(
  endpoint: OpenAIEndpoint,
  request: ChatRequest,
  options: StreamOptions = {},
): Promise<ChatResult> {
  let content = ''
  let reasoning = ''
  let usage: Usage | null = null
  let finishReason: string | null = null

  for await (const event of streamChat(endpoint, request, options)) {
    if (event.type === 'content') {
      content += event.delta
      options.onDelta?.({ content: event.delta })
    } else if (event.type === 'reasoning') {
      reasoning += event.delta
      options.onDelta?.({ reasoning: event.delta })
    } else if (event.type === 'usage') usage = event.usage
    else if (event.type === 'finish') finishReason = event.reason
  }

  return { content, reasoning, usage, finishReason }
}
