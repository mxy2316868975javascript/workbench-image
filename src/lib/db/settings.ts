import { DEFAULT_MODEL_SETTINGS, type ModelSettings } from '@/settings/types'
import { getDB } from './core'

const MODEL_SETTINGS_KEY = 'model'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** 把库里读出的任意结构合并到默认值，损坏字段回退默认值。 */
export function sanitizeModelSettings(raw: unknown): ModelSettings {
  if (!isRecord(raw)) return { ...DEFAULT_MODEL_SETTINGS, defaults: { ...DEFAULT_MODEL_SETTINGS.defaults } }

  const defaults = isRecord(raw.defaults) ? raw.defaults : {}

  return {
    baseUrl: typeof raw.baseUrl === 'string' ? raw.baseUrl : DEFAULT_MODEL_SETTINGS.baseUrl,
    apiKey: typeof raw.apiKey === 'string' ? raw.apiKey : DEFAULT_MODEL_SETTINGS.apiKey,
    model: typeof raw.model === 'string' ? raw.model : DEFAULT_MODEL_SETTINGS.model,
    concurrency:
      typeof raw.concurrency === 'number' && Number.isFinite(raw.concurrency)
        ? raw.concurrency
        : DEFAULT_MODEL_SETTINGS.concurrency,
    defaults: {
      size: typeof defaults.size === 'string' ? defaults.size : DEFAULT_MODEL_SETTINGS.defaults.size,
      quality:
        defaults.quality === 'low' ||
        defaults.quality === 'medium' ||
        defaults.quality === 'high' ||
        defaults.quality === 'auto'
          ? defaults.quality
          : DEFAULT_MODEL_SETTINGS.defaults.quality,
      background:
        defaults.background === 'auto' || defaults.background === 'transparent' || defaults.background === 'opaque'
          ? defaults.background
          : DEFAULT_MODEL_SETTINGS.defaults.background,
      outputFormat:
        defaults.outputFormat === 'png' || defaults.outputFormat === 'jpeg' || defaults.outputFormat === 'webp'
          ? defaults.outputFormat
          : DEFAULT_MODEL_SETTINGS.defaults.outputFormat,
    },
  }
}

export async function loadModelSettings(): Promise<ModelSettings> {
  try {
    const db = await getDB()
    return sanitizeModelSettings(await db.get('settings', MODEL_SETTINGS_KEY))
  } catch {
    return sanitizeModelSettings(undefined)
  }
}

export async function saveModelSettings(settings: ModelSettings): Promise<void> {
  const db = await getDB()
  await db.put('settings', settings, MODEL_SETTINGS_KEY)
}

export async function deleteModelSettings(): Promise<void> {
  const db = await getDB()
  await db.delete('settings', MODEL_SETTINGS_KEY)
}
