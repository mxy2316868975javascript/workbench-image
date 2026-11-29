/**
 * 正文配图 Repository：项目读写 + 文本端点设置。
 * 项目里只存文章、shot、IP 快照和 QA；图片在主 store 的 tasks/images。
 */
import { DEFAULT_ILLUSTRATION_SETTINGS } from '../types'
import type { IllustrationProject, IllustrationSettings } from '../types'
import { getDB } from './core'
import { deleteKV, getKV, setKV } from './kv'
import { sanitizeProject } from '../illustration/project'

const SETTINGS_KEY = 'illustration'
const LEGACY_SETTINGS_KEY = 'manga'

export async function loadIllustrationSettings(): Promise<IllustrationSettings> {
  try {
    const saved = (await getKV<Partial<IllustrationSettings>>(SETTINGS_KEY)) ?? {}
    if (saved.textBaseUrl) return { ...DEFAULT_ILLUSTRATION_SETTINGS, ...saved }
    // 旧漫画模块的文本端点仍然有用：迁移一次，然后删掉旧键。
    const legacy = (await getKV<Partial<IllustrationSettings>>(LEGACY_SETTINGS_KEY)) ?? {}
    if (legacy.textBaseUrl) {
      const migrated = { ...DEFAULT_ILLUSTRATION_SETTINGS, ...legacy }
      await setKV(SETTINGS_KEY, migrated)
      await deleteKV(LEGACY_SETTINGS_KEY)
      return migrated
    }
    return { ...DEFAULT_ILLUSTRATION_SETTINGS }
  } catch {
    return { ...DEFAULT_ILLUSTRATION_SETTINGS }
  }
}

export async function saveIllustrationSettings(settings: IllustrationSettings): Promise<void> {
  await setKV(SETTINGS_KEY, settings)
}

export async function getRawIllustrationSettings(): Promise<IllustrationSettings | undefined> {
  return getKV<IllustrationSettings>(SETTINGS_KEY)
}

export async function putIllustrationProject(project: IllustrationProject): Promise<void> {
  const db = await getDB()
  await db.put('illustrationProjects', project)
}

export async function getIllustrationProject(id: string): Promise<IllustrationProject | undefined> {
  const db = await getDB()
  const raw = await db.get('illustrationProjects', id)
  return raw ? sanitizeProject(raw) : undefined
}

export async function deleteIllustrationProject(id: string): Promise<void> {
  const db = await getDB()
  await db.delete('illustrationProjects', id)
}

export async function listIllustrationProjects(): Promise<IllustrationProject[]> {
  const db = await getDB()
  const projects = await db.getAll('illustrationProjects')
  return projects
    .map(sanitizeProject)
    .filter((project): project is IllustrationProject => !!project)
    .sort((a, b) => b.updatedAt - a.updatedAt)
}
