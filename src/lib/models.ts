import { AppError } from './errors'
import { fetchJson } from './http'

export interface ModelEndpoint {
  baseUrl: string
  apiKey: string
}

interface ModelsResponse {
  data?: Array<{ id?: string }>
}

/** 读取端点支持的模型列表；只依赖 /models 的 OpenAI 兼容结构。 */
export async function listModels(endpoint: ModelEndpoint): Promise<string[]> {
  const baseUrl = endpoint.baseUrl.trim().replace(/\/+$/, '')
  if (!baseUrl) {
    throw new AppError({ kind: 'validation', message: '请先填写模型端点地址' })
  }

  const headers: Record<string, string> = {}
  if (endpoint.apiKey.trim()) {
    headers.Authorization = `Bearer ${endpoint.apiKey.trim()}`
  }

  const json = await fetchJson<ModelsResponse>(`${baseUrl}/models`, { headers })
  const ids = (json.data ?? [])
    .map((item) => item.id)
    .filter((id): id is string => typeof id === 'string' && id.trim().length > 0)

  return [...new Set(ids)].sort()
}
