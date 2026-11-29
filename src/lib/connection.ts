/** 端点连通性探测：GET {baseUrl}/models，仅在设置页“测试连接”时主动调用 */
import { formatEndpoint, type OperationTrace } from './operation-log'

export interface ModelsProbe {
  status: 'ok' | 'unknown' | 'fail'
  models: string[]
  message?: string
}

const TIMEOUT_MS = 5000

export async function fetchModels(
  baseUrl: string,
  apiKey: string,
  timeoutMs = TIMEOUT_MS,
  trace?: OperationTrace,
): Promise<ModelsProbe> {
  const base = baseUrl.trim().replace(/\/+$/, '')
  if (!base) return { status: 'fail', models: [], message: '端点地址为空' }

  const startedAt = Date.now()
  trace?.event('info', 'request', '请求 /models', { endpoint: formatEndpoint(base, '/models') })
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch(`${base}/models`, {
      headers: apiKey ? { Authorization: `Bearer ${apiKey}` } : undefined,
      signal: controller.signal,
    })
    trace?.event('debug', 'http', `HTTP ${res.status}`, {
      httpStatus: res.status,
      durationMs: Date.now() - startedAt,
    })
    // 部分端点不实现 /models，不能据此判断端点不可用
    if (res.status === 404) {
      trace?.event('warn', 'http', '端点不支持 /models', { httpStatus: 404 })
      return { status: 'unknown', models: [], message: '端点不支持 /models' }
    }
    if (!res.ok) {
      trace?.event('error', 'http', `HTTP ${res.status}`, { httpStatus: res.status })
      return { status: 'fail', models: [], message: `HTTP ${res.status}` }
    }
    const json = await res.json().catch(() => null)
    const data = Array.isArray(json?.data) ? json.data : []
    const models: string[] = data.map((m: unknown) => (m as { id?: unknown })?.id).filter(Boolean) as string[]
    trace?.event('info', 'result', `返回 ${models.length} 个模型`, {
      models: models.length,
      durationMs: Date.now() - startedAt,
    })
    return { status: 'ok', models }
  } catch (err) {
    const aborted = (err as Error)?.name === 'AbortError'
    const message = aborted ? `连接超时（${Math.round(timeoutMs / 1000)}s）` : err instanceof Error ? err.message : String(err)
    trace?.event('error', 'error', message)
    return { status: 'fail', models: [], message }
  } finally {
    clearTimeout(timer)
  }
}
