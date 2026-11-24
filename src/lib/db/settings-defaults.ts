import type { Settings } from '../types'
import { DEFAULT_PARAMS } from '../types'

export const FALLBACK_SETTINGS: Settings = {
  baseUrl: import.meta.env.VITE_DEFAULT_BASE_URL || '/api/relay/v1',
  // 仅开发环境允许从 env 读 Key；生产构建必须通过设置面板填写
  apiKey: import.meta.env.DEV ? (import.meta.env.VITE_DEFAULT_API_KEY ?? '') : '',
  model: import.meta.env.VITE_DEFAULT_MODEL || 'gpt-image-1',
  concurrency: 2,
  autoRetry: true,
  defaultParams: { ...DEFAULT_PARAMS },
}
