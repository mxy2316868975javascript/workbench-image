import { AppError } from '../errors'
import { readErrorDetail } from '../http'
import type { OpenAIEndpoint, StreamOptions } from './types'

const DEFAULT_CONNECT_TIMEOUT_MS = 30_000
// 推理模型可能在输出前长时间思考，文本流给足 3 分钟；图片调用会显式传 120 秒。
const DEFAULT_IDLE_TIMEOUT_MS = 180_000

type AbortKind = 'user' | 'connect' | 'idle' | null

export interface PostEventStreamOptions extends StreamOptions {
  headers?: Record<string, string>
}

export interface OpenedStream {
  response: Response
  /** 已转小写；调用方用 includes('text/event-stream') 判断 */
  contentType: string
  chunks: AsyncIterable<Uint8Array>
}

/** 与设置页一致：允许 http(s) 绝对地址或以 / 开头的同源路径。 */
export function normalizeBaseUrl(baseUrl: string): string {
  const value = baseUrl.trim().replace(/\/+$/, '')
  if (!value) {
    throw new AppError({ kind: 'validation', message: '请先填写模型端点地址' })
  }
  if (value.startsWith('/')) {
    if (value.startsWith('//')) {
      throw new AppError({ kind: 'validation', message: '端点地址不能是以 // 开头的协议相对地址' })
    }
    return value
  }

  try {
    const url = new URL(value)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('unsupported protocol')
  } catch {
    throw new AppError({ kind: 'validation', message: '端点地址需以 http(s):// 或 / 开头' })
  }
  return value
}

function buildHeaders(
  endpoint: OpenAIEndpoint,
  extra: Record<string, string> | undefined,
  json: boolean,
): Record<string, string> {
  const headers: Record<string, string> = { Accept: 'text/event-stream' }
  // FormData 的 boundary 必须由浏览器自己生成，手动设置会让上游解析失败
  if (json) headers['Content-Type'] = 'application/json'
  const apiKey = endpoint.apiKey?.trim()
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`
  return { ...headers, ...endpoint.headers, ...extra }
}

function connectionError(kind: AbortKind, timeoutMs: number, cause: unknown): AppError {
  if (kind === 'user') return new AppError({ kind: 'aborted', message: '请求已取消', cause })
  if (kind === 'connect') {
    return new AppError({ kind: 'timeout', message: `连接超时（${Math.round(timeoutMs / 1000)} 秒）`, cause })
  }
  return new AppError({
    kind: 'network',
    message: '网络请求失败：端点可能不可达，或没有允许浏览器跨域（CORS）',
    cause,
  })
}

function streamError(kind: AbortKind, timeoutMs: number, cause: unknown): AppError {
  if (kind === 'user') return new AppError({ kind: 'aborted', message: '请求已取消', cause })
  if (kind === 'idle') {
    return new AppError({
      kind: 'timeout',
      message: `流式响应中断：${Math.round(timeoutMs / 1000)} 秒没有收到新数据`,
      cause,
    })
  }
  if (cause instanceof DOMException && cause.name === 'AbortError') {
    return new AppError({ kind: 'aborted', message: '请求已取消', cause })
  }
  return new AppError({
    kind: 'network',
    message: '网络连接中断：端点可能已关闭连接，或被网关超时截断',
    cause,
  })
}

/**
 * 发起 POST 并返回原始流。
 * 只把 HTTP / 网络 / 取消错误翻译成 AppError，协议差异留给 chat/images 层。
 */
async function postStream(
  endpoint: OpenAIEndpoint,
  path: string,
  body: BodyInit,
  json: boolean,
  options: PostEventStreamOptions,
): Promise<OpenedStream> {
  const { signal, connectTimeoutMs = DEFAULT_CONNECT_TIMEOUT_MS, idleTimeoutMs = DEFAULT_IDLE_TIMEOUT_MS } = options
  const url = `${normalizeBaseUrl(endpoint.baseUrl)}${path}`
  const state: { kind: AbortKind } = { kind: null }

  if (signal?.aborted) {
    throw new AppError({ kind: 'aborted', message: '请求已取消' })
  }

  const controller = new AbortController()
  const forwardAbort = () => {
    state.kind = 'user'
    controller.abort()
  }
  signal?.addEventListener('abort', forwardAbort, { once: true })

  const connectTimer = setTimeout(() => {
    state.kind = 'connect'
    controller.abort()
  }, connectTimeoutMs)

  let response: Response
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: buildHeaders(endpoint, options.headers, json),
      body,
      signal: controller.signal,
    })
  } catch (error) {
    clearTimeout(connectTimer)
    signal?.removeEventListener('abort', forwardAbort)
    throw connectionError(state.kind, connectTimeoutMs, error)
  }
  clearTimeout(connectTimer)

  if (!response.ok) {
    const detail = await readErrorDetail(response)
    signal?.removeEventListener('abort', forwardAbort)
    const hint =
      response.status === 404
        ? '；检查 relay 是否重复拼接 /v1、模型名是否有效'
        : response.status === 401 || response.status === 403
          ? '；检查 API Key 是否有权限'
          : ''
    throw new AppError({
      kind: 'http',
      status: response.status,
      message: `HTTP ${response.status}：${detail}${hint}`,
    })
  }

  const contentType = (response.headers.get('content-type') ?? '').toLowerCase()
  if (!response.body) {
    signal?.removeEventListener('abort', forwardAbort)
    throw new AppError({ kind: 'http', status: response.status, message: '端点没有返回响应体' })
  }

  const chunks = readChunks(response.body, controller, signal, forwardAbort, state, idleTimeoutMs)
  return { response, contentType, chunks }
}

/** JSON 请求体，用于 chat/completions 与 images/generations。 */
export function postEventStream(
  endpoint: OpenAIEndpoint,
  path: string,
  body: unknown,
  options: PostEventStreamOptions = {},
): Promise<OpenedStream> {
  return postStream(endpoint, path, JSON.stringify(body), true, options)
}

/** multipart 请求体，用于 images/edits 的参考图上传。 */
export function postFormStream(
  endpoint: OpenAIEndpoint,
  path: string,
  form: FormData,
  options: PostEventStreamOptions = {},
): Promise<OpenedStream> {
  return postStream(endpoint, path, form, false, options)
}

async function* readChunks(
  body: ReadableStream<Uint8Array>,
  controller: AbortController,
  externalSignal: AbortSignal | undefined,
  forwardAbort: () => void,
  state: { kind: AbortKind },
  idleTimeoutMs: number,
): AsyncGenerator<Uint8Array> {
  const reader = body.getReader()
  try {
    while (true) {
      const timer = setTimeout(() => {
        state.kind = 'idle'
        controller.abort()
      }, idleTimeoutMs)

      let result: ReadableStreamReadResult<Uint8Array>
      try {
        result = await reader.read()
      } catch (error) {
        clearTimeout(timer)
        throw streamError(state.kind, idleTimeoutMs, error)
      }
      // 先停表再交给调用方，避免消费方处理慢时被误判为空闲超时
      clearTimeout(timer)
      if (result.done) return
      yield result.value
    }
  } finally {
    externalSignal?.removeEventListener('abort', forwardAbort)
    try {
      await reader.cancel()
    } catch {
      // 连接已断开时 cancel 可能失败，忽略
    }
  }
}

/** 非 SSE 兜底：把整个响应体读成文本。 */
export async function readAllText(chunks: AsyncIterable<Uint8Array>): Promise<string> {
  const decoder = new TextDecoder()
  let text = ''
  for await (const chunk of chunks) {
    text += decoder.decode(chunk, { stream: true })
  }
  text += decoder.decode()
  return text
}
