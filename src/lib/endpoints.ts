/**
 * 应用端点：`.env` 提供默认值，页面设置弹窗可在浏览器本地覆盖。
 * baseUrl / model 默认值由 vite.config 的 define 注入；API Key 默认留空，由 dev/preview 代理注入 Authorization。
 * 页面手动填写的 Key 只保存在本机 IndexedDB，由浏览器请求时通过 Authorization 发送。
 */

import { createStore } from 'zustand/vanilla'
import type { ImageReferenceMode } from './openai/types'

export interface EnvEndpoint {
  baseUrl: string
  model: string
  /** 为空时不发 Authorization；只存在内存或本地存储，不写进日志 */
  apiKey?: string
}

export interface ImageEndpoint extends EnvEndpoint {
  /** edits：/images/edits multipart；generations：把参考图塞进 JSON image 数组 */
  refMode: ImageReferenceMode
}

export interface AppEndpoints {
  image: ImageEndpoint
  text: EnvEndpoint
}

export interface EndpointFieldErrors {
  baseUrl?: string
  model?: string
  apiKey?: string
  refMode?: string
}

export interface EndpointErrors {
  image: EndpointFieldErrors
  text: EndpointFieldErrors
}

declare const __WORKBENCH_ENDPOINTS__: AppEndpoints

function normalizeEnvEndpoints(raw: AppEndpoints): AppEndpoints {
  return {
    image: {
      baseUrl: raw.image?.baseUrl?.trim() ?? '',
      model: raw.image?.model?.trim() ?? '',
      apiKey: '',
      refMode: raw.image?.refMode === 'generations' ? 'generations' : 'edits',
    },
    text: {
      baseUrl: raw.text?.baseUrl?.trim() ?? '',
      model: raw.text?.model?.trim() ?? '',
      apiKey: '',
    },
  }
}

/** `.env` 默认端点：恢复默认与未保存本地覆盖时使用。 */
export const ENV_ENDPOINTS: AppEndpoints = normalizeEnvEndpoints(__WORKBENCH_ENDPOINTS__)

interface EndpointStoreState {
  endpoints: AppEndpoints
  hydrated: boolean
}

export const endpointStore = createStore<EndpointStoreState>(() => ({
  endpoints: ENV_ENDPOINTS,
  hydrated: false,
}))

export function getEndpoints(): AppEndpoints {
  return endpointStore.getState().endpoints
}

export function setEndpoints(next: AppEndpoints): void {
  endpointStore.setState({ endpoints: next })
}

/** 实时读取当前生效端点，兼容已有非 React 调用点。 */
export const ENDPOINTS: AppEndpoints = {
  get image() {
    return endpointStore.getState().endpoints.image
  },
  get text() {
    return endpointStore.getState().endpoints.text
  },
}

function trimBaseUrl(baseUrl: string): string {
  return baseUrl.trim().replace(/\/+$/, '')
}

/** 与 transport.normalizeBaseUrl 保持同一规则：允许 http(s) 绝对地址或以 / 开头的同源路径。 */
function validateBaseUrl(baseUrl: string): string | null {
  const value = trimBaseUrl(baseUrl)
  if (!value) return '请填写端点地址'
  if (value.startsWith('/')) {
    if (value.startsWith('//')) return '端点地址不能是以 // 开头的协议相对地址'
    return null
  }
  try {
    const url = new URL(value)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return '端点地址需以 http(s):// 或 / 开头'
  } catch {
    return '端点地址需以 http(s):// 或 / 开头'
  }
  return null
}

export function normalizeEndpoints(input: AppEndpoints): AppEndpoints {
  return {
    image: {
      baseUrl: trimBaseUrl(input.image.baseUrl),
      model: input.image.model.trim(),
      apiKey: (input.image.apiKey ?? '').trim(),
      refMode: input.image.refMode === 'generations' ? 'generations' : 'edits',
    },
    text: {
      baseUrl: trimBaseUrl(input.text.baseUrl),
      model: input.text.model.trim(),
      apiKey: (input.text.apiKey ?? '').trim(),
    },
  }
}

export function validateEndpoints(input: AppEndpoints): EndpointErrors {
  const errors: EndpointErrors = { image: {}, text: {} }

  for (const kind of ['image', 'text'] as const) {
    const endpoint = input[kind]
    const baseUrlError = validateBaseUrl(endpoint.baseUrl)
    if (baseUrlError) {
      errors[kind].baseUrl = baseUrlError
    }

    if (!endpoint.model.trim()) {
      errors[kind].model = '请填写模型名称'
    }
  }

  if (input.image.refMode !== 'edits' && input.image.refMode !== 'generations') {
    errors.image.refMode = '参考图模式只能是 edits 或 generations'
  }

  return errors
}

export function hasEndpointErrors(errors: EndpointErrors): boolean {
  return Object.keys(errors.image).length > 0 || Object.keys(errors.text).length > 0
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function readString(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

/** 从 OpenAI 兼容的 /models 响应中提取模型 ID；兼容 data/models 数组与字符串项。 */
export function extractModelIds(payload: unknown): string[] {
  if (!isRecord(payload)) return []
  const list = Array.isArray(payload.data) ? payload.data : Array.isArray(payload.models) ? payload.models : []
  const ids: string[] = []
  for (const item of list) {
    if (typeof item === 'string') {
      if (item.trim()) ids.push(item.trim())
      continue
    }
    if (!isRecord(item)) continue
    const id = readString(item.id).trim() || readString(item.model).trim() || readString(item.name).trim()
    if (id) ids.push(id)
  }
  return ids
}

/** 解析 IndexedDB 中的本地覆盖；字段缺失或非法时返回 null，由调用方回退 `.env` 默认。 */
export function parseStoredEndpoints(raw: unknown): AppEndpoints | null {
  if (!isRecord(raw) || !isRecord(raw.image) || !isRecord(raw.text)) return null

  const candidate: AppEndpoints = {
    image: {
      baseUrl: readString(raw.image.baseUrl),
      model: readString(raw.image.model),
      apiKey: readString(raw.image.apiKey),
      refMode: raw.image.refMode === 'generations' ? 'generations' : 'edits',
    },
    text: {
      baseUrl: readString(raw.text.baseUrl),
      model: readString(raw.text.model),
      apiKey: readString(raw.text.apiKey),
    },
  }
  if (raw.image.refMode !== 'edits' && raw.image.refMode !== 'generations') return null
  if (hasEndpointErrors(validateEndpoints(candidate))) return null
  return normalizeEndpoints(candidate)
}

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
