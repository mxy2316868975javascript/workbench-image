import { DEFAULT_MANGA_SETTINGS } from '../types'
import type { MangaProject, MangaSettings } from '../types'
import { getDB } from './core'
import { getKV, setKV } from './kv'

export async function loadMangaSettings(): Promise<MangaSettings> {
  try {
    const saved = (await getKV<Partial<MangaSettings>>('manga')) ?? {}
    if (!saved.textBaseUrl) return { ...DEFAULT_MANGA_SETTINGS }
    return { ...DEFAULT_MANGA_SETTINGS, ...saved }
  } catch {
    return { ...DEFAULT_MANGA_SETTINGS }
  }
}

export async function saveMangaSettings(settings: MangaSettings): Promise<void> {
  await setKV('manga', settings)
}

export async function getRawMangaSettings(): Promise<MangaSettings | undefined> {
  return getKV<MangaSettings>('manga')
}

export async function putMangaProject(project: MangaProject): Promise<void> {
  const db = await getDB()
  await db.put('mangaProjects', project)
}

export async function getMangaProject(id: string): Promise<MangaProject | undefined> {
  const db = await getDB()
  return db.get('mangaProjects', id)
}

export async function deleteMangaProject(id: string): Promise<void> {
  const db = await getDB()
  await db.delete('mangaProjects', id)
}

export async function listMangaProjects(): Promise<MangaProject[]> {
  const db = await getDB()
  const projects = await db.getAll('mangaProjects')
  return projects.sort((a, b) => b.updatedAt - a.updatedAt)
}

/** 将上次会话遗留的漫画生成项标记为失败。 */
export async function sweepStaleManga(): Promise<number> {
  const db = await getDB()
  const projects = await db.getAll('mangaProjects')
  const stale = new Set(['generating', 'queued'])
  let count = 0
  for (const project of projects) {
    let dirty = false
    const fix = (item: { status: string; error?: string }) => {
      if (stale.has(item.status)) {
        item.status = 'failed'
        item.error = '应用关闭或页面刷新导致中断，可重试'
        dirty = true
        count++
      }
    }
    for (const character of project.characters) fix(character)
    for (const scene of project.scenes) fix(scene)
    if (dirty) await putMangaProject(project)
  }
  return count
}
