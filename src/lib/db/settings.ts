import type { Settings } from '../types'
import { DEFAULT_PARAMS } from '../types'
import { getDB } from './core'
import { deleteKV } from './kv'

export const FALLBACK_SETTINGS: Settings = {
  baseUrl: import.meta.env.VITE_DEFAULT_BASE_URL || '/api/relay/v1',
  // 仅开发环境允许从 env 读 Key；生产构建必须通过设置面板填写
  apiKey: import.meta.env.DEV ? (import.meta.env.VITE_DEFAULT_API_KEY ?? '') : '',
  model: import.meta.env.VITE_DEFAULT_MODEL || 'gpt-image-1',
  concurrency: 2,
  autoRetry: true,
  defaultParams: { ...DEFAULT_PARAMS },
}

export async function loadSettings(): Promise<Settings> {
  try {
    const db = await getDB()
    const saved = (await db.get('settings', 'app')) as Settings | undefined
    if (!saved) return { ...FALLBACK_SETTINGS }
    return {
      ...FALLBACK_SETTINGS,
      ...saved,
      defaultParams: { ...DEFAULT_PARAMS, ...(saved.defaultParams ?? {}) },
    }
  } catch {
    return { ...FALLBACK_SETTINGS }
  }
}

export async function saveSettings(settings: Settings): Promise<void> {
  const db = await getDB()
  await db.put('settings', settings, 'app')
}

export async function getRawSettings(): Promise<Settings | undefined> {
  const db = await getDB()
  return (await db.get('settings', 'app')) as Settings | undefined
}

/** 清理已移除模板库遗留的缓存，避免旧版本缓存继续占用空间。 */
export async function cleanupRemovedLibraryCaches(): Promise<void> {
  const removedKeys = ['vivid-cards', 'shuixian-library', 'ecom-templates']
  for (const key of removedKeys) {
    try {
      await deleteKV(key)
    } catch {
      /* 单个缓存清理失败不影响启动 */
    }
  }
}
