export type Quality = 'low' | 'medium' | 'high' | 'auto'
export type Background = 'auto' | 'transparent' | 'opaque'
export type OutputFormat = 'png' | 'jpeg' | 'webp'

export interface ModelDefaults {
  size: string
  quality: Quality
  background: Background
  outputFormat: OutputFormat
}

export interface ModelSettings {
  /** 兼容 OpenAI 协议的 Base URL，例如 https://api.openai.com/v1 */
  baseUrl: string
  /** 只保存在本机 IndexedDB；本地无鉴权端点可留空 */
  apiKey: string
  model: string
  concurrency: number
  defaults: ModelDefaults
}

export const DEFAULT_MODEL_SETTINGS: ModelSettings = {
  baseUrl: '',
  apiKey: '',
  model: 'gpt-image-1',
  concurrency: 2,
  defaults: {
    size: '1024x1024',
    quality: 'high',
    background: 'auto',
    outputFormat: 'png',
  },
}

/** 端点与模型都填写后，才认为配置可用。 */
export function isConfigured(settings: ModelSettings): boolean {
  return settings.baseUrl.trim().length > 0 && settings.model.trim().length > 0
}

/** 展示用摘要：隐藏路径与查询串，只保留来源。 */
export function describeBaseUrl(baseUrl: string): string {
  const value = baseUrl.trim()
  if (!value) return '未配置'
  if (value.startsWith('/')) return value
  try {
    return new URL(value).host
  } catch {
    return value
  }
}
