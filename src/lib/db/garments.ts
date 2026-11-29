/**
 * 服装拆解的持久化：项目存 object store，模型设置走通用 KV。
 * 读取时统一 sanitize，损坏记录不影响列表。
 */
import { DEFAULT_GARMENT_SETTINGS, type GarmentProject, type GarmentSettings } from '../garment/types'
import { sanitizeGarmentProject } from '../garment/spec'
import { getDB } from './core'
import { getKV, setKV } from './kv'

const SETTINGS_KEY = 'garment-settings'

export async function putGarmentProject(project: GarmentProject): Promise<void> {
  const db = await getDB()
  await db.put('garmentProjects', project)
}

export async function getGarmentProject(id: string): Promise<GarmentProject | undefined> {
  const db = await getDB()
  return sanitizeGarmentProject(await db.get('garmentProjects', id))
}

/** 列表按更新时间倒序；非法记录直接丢弃 */
export async function listGarmentProjects(): Promise<GarmentProject[]> {
  const db = await getDB()
  const raw = await db.getAll('garmentProjects')
  return raw
    .map((item) => sanitizeGarmentProject(item))
    .filter((item): item is GarmentProject => !!item)
    .sort((a, b) => b.updatedAt - a.updatedAt)
}

export async function deleteGarmentProject(id: string): Promise<void> {
  const db = await getDB()
  await db.delete('garmentProjects', id)
}

export async function loadGarmentSettings(): Promise<GarmentSettings> {
  const saved = await getKV<Partial<GarmentSettings>>(SETTINGS_KEY)
  return {
    baseUrl: typeof saved?.baseUrl === 'string' ? saved.baseUrl : DEFAULT_GARMENT_SETTINGS.baseUrl,
    apiKey: typeof saved?.apiKey === 'string' ? saved.apiKey : DEFAULT_GARMENT_SETTINGS.apiKey,
    model: typeof saved?.model === 'string' ? saved.model : DEFAULT_GARMENT_SETTINGS.model,
  }
}

export async function saveGarmentSettings(settings: GarmentSettings): Promise<void> {
  await setKV(SETTINGS_KEY, settings)
}
