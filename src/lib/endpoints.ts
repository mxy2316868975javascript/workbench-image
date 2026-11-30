/**
 * 应用端点：只在 .env 配置，页面只读。
 * baseUrl / model 由 vite.config 的 define 注入；API Key 不进前端，由 dev/preview 代理注入 Authorization。
 */

import type { ImageReferenceMode } from './openai/types'

export interface EnvEndpoint {
  baseUrl: string
  model: string
}

export interface ImageEndpoint extends EnvEndpoint {
  /** edits：/images/edits multipart；generations：把参考图塞进 JSON image 数组 */
  refMode: ImageReferenceMode
}

export interface AppEndpoints {
  image: ImageEndpoint
  text: EnvEndpoint
  garment: EnvEndpoint
}

declare const __WORKBENCH_ENDPOINTS__: AppEndpoints

export const ENDPOINTS: AppEndpoints = __WORKBENCH_ENDPOINTS__

export function isEndpointConfigured(endpoint: EnvEndpoint): boolean {
  return endpoint.baseUrl.trim().length > 0 && endpoint.model.trim().length > 0
}

/** 展示用摘要：隐藏路径与查询串，只保留来源。 */
export function describeEndpoint(baseUrl: string): string {
  const value = baseUrl.trim()
  if (!value) return '未配置'
  if (value.startsWith('/')) return value
  try {
    return new URL(value).host
  } catch {
    return value
  }
}
