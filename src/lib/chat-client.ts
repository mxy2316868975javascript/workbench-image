import { sseEvents } from './sse'
import { readApiError } from './llm'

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
}

export interface ChatChoice {
  finishReason?: string
  content?: unknown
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

export async function requestChatJson(options: ChatRequestOptions): Promise<ChatChoice> {
  if (!options.model.trim()) throw new Error('还没有配置文本模型')
  const endpoint = endpointOf(options.baseUrl)
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${options.apiKey}`,
      'Content-Type': 'application/json',
    },
    signal: options.signal,
    body: requestBody(options, false),
  })
  if (!response.ok) throw new Error(await readApiError(response))
  const json = (await response.json()) as {
    choices?: Array<{ finish_reason?: string; message?: { content?: unknown } }>
  }
  const choice = json.choices?.[0]
  return { finishReason: choice?.finish_reason, content: choice?.message?.content }
}

export interface ChatStreamEvent {
  finishReason?: string
  content?: string
  reasoning?: string
}

export async function* streamChat(options: ChatRequestOptions): AsyncGenerator<ChatStreamEvent> {
  if (!options.model.trim()) throw new Error('还没有配置文本模型')
  const endpoint = endpointOf(options.baseUrl)
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${options.apiKey}`,
      'Content-Type': 'application/json',
    },
    signal: options.signal,
    body: requestBody(options, true),
  })
  if (!response.ok) throw new Error(await readApiError(response))
  if (!response.body) throw new Error('端点未返回流式响应体')

  for await (const event of sseEvents(response.body)) {
    if (event.data === '[DONE]') break
    if (!event.data) continue
    let json: {
      error?: { message?: string }
      choices?: Array<{
        finish_reason?: string
        delta?: { content?: unknown; reasoning_content?: unknown }
      }>
    }
    try {
      json = JSON.parse(event.data)
    } catch {
      continue
    }
    if (json.error) throw new Error(json.error.message ?? '端点返回错误')
    const choice = json.choices?.[0]
    yield {
      finishReason: choice?.finish_reason,
      content: typeof choice?.delta?.content === 'string' ? choice.delta.content : undefined,
      reasoning: typeof choice?.delta?.reasoning_content === 'string' ? choice.delta.reasoning_content : undefined,
    }
  }
}
