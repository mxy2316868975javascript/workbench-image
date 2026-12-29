/** 端点设置弹窗的「测试连接」：文本发一次极短对话，图片用 /models 校验连通、鉴权与模型名。 */

import { type EnvEndpoint, extractModelIds, type ImageEndpoint } from './endpoints'
import { messageOf } from './errors'
import { chatText } from './openai/chat'
import { normalizeBaseUrl } from './openai/transport'

export interface EndpointTestResult {
  ok: boolean
  message: string
}

interface TimeoutHandle {
  signal: AbortSignal
  timedOut: () => boolean
  cleanup: () => void
}

function withTimeout(ms: number): TimeoutHandle {
  const controller = new AbortController()
  let expired = false
  const timer = setTimeout(() => {
    expired = true
    controller.abort()
  }, ms)
  return {
    signal: controller.signal,
    timedOut: () => expired,
    cleanup: () => clearTimeout(timer),
  }
}

function toRequestEndpoint(endpoint: EnvEndpoint): { baseUrl: string; apiKey?: string } {
  return {
    baseUrl: normalizeBaseUrl(endpoint.baseUrl),
    apiKey: endpoint.apiKey?.trim() || undefined,
  }
}

/** 文本端点：发一条 max_tokens=1 的非流式对话，验证地址、鉴权、模型与 CORS。 */
export async function testTextEndpoint(endpoint: EnvEndpoint): Promise<EndpointTestResult> {
  const timeout = withTimeout(30_000)
  try {
    const model = endpoint.model.trim()
    await chatText(
      toRequestEndpoint(endpoint),
      {
        model,
        messages: [{ role: 'user', content: 'ping' }],
        maxTokens: 1,
        temperature: 0,
        stream: false,
      },
      {
        signal: timeout.signal,
        connectTimeoutMs: 15_000,
        idleTimeoutMs: 30_000,
        logLabel: '端点测试',
      },
    )
    return { ok: true, message: `连接成功，模型 ${model} 已返回响应` }
  } catch (error) {
    return {
      ok: false,
      message: timeout.timedOut() ? '测试超时（30 秒）' : `测试失败：${messageOf(error)}`,
    }
  } finally {
    timeout.cleanup()
  }
}

/** 图片端点：调用 /models 检查地址、鉴权与模型列表，不实际生成图片。 */
export async function testImageEndpoint(endpoint: ImageEndpoint): Promise<EndpointTestResult> {
  const timeout = withTimeout(15_000)
  try {
    const requestEndpoint = toRequestEndpoint(endpoint)
    const headers: Record<string, string> = { Accept: 'application/json' }
    if (requestEndpoint.apiKey) headers.Authorization = `Bearer ${requestEndpoint.apiKey}`
    const response = await fetch(`${requestEndpoint.baseUrl}/models`, {
      method: 'GET',
      headers,
      signal: timeout.signal,
    })

    if (!response.ok) {
      let detail = ''
      try {
        detail = (await response.text()).replace(/\s+/g, ' ').trim().slice(0, 200)
      } catch {
        // 错误响应体读取失败时只展示状态码
      }
      const hint =
        response.status === 401 || response.status === 403
          ? '；检查 API Key 是否有权限'
          : response.status === 404
            ? '；检查 Base URL 是否正确，或端点是否支持 /models'
            : ''
      return {
        ok: false,
        message: `HTTP ${response.status}：${detail || response.statusText || '请求失败'}${hint}`,
      }
    }

    const raw = await response.text()
    let payload: unknown = null
    try {
      payload = JSON.parse(raw)
    } catch {
      return { ok: false, message: '端点返回的不是合法 JSON，可能是网关错误页或地址不对' }
    }

    const model = endpoint.model.trim()
    const ids = extractModelIds(payload)
    if (ids.length > 0 && !ids.includes(model)) {
      return { ok: false, message: `端点可访问，但模型列表中未找到 ${model}` }
    }
    return {
      ok: true,
      message:
        ids.length > 0
          ? `连接成功，模型 ${model} 在模型列表中（仅验证 /models，未实际生图）`
          : `连接成功，端点返回 200（未解析到模型列表，仅验证连通与鉴权）`,
    }
  } catch (error) {
    if (timeout.timedOut()) return { ok: false, message: '测试超时（15 秒）' }
    return {
      ok: false,
      message: `网络请求失败：端点可能不可达，或没有允许浏览器跨域（CORS）${error instanceof Error && error.message ? `（${error.message}）` : ''}`,
    }
  } finally {
    timeout.cleanup()
  }
}
