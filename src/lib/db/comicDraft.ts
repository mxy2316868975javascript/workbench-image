import { type ComicDraft, sanitizeComicDraft } from '../comic'
import { getDB } from './core'

const DRAFT_KEY = 'comic-draft-v1'

const db = () => getDB()

/** 读取本机草稿；结构不合法时回退 null，让页面用默认值。 */
export async function loadComicDraft(): Promise<ComicDraft | null> {
  try {
    const raw = await (await db()).get('settings', DRAFT_KEY)
    return sanitizeComicDraft(raw)
  } catch (error) {
    console.warn('[comic] 读取草稿失败', error)
    return null
  }
}

export async function saveComicDraft(draft: ComicDraft): Promise<void> {
  await (await db()).put('settings', draft, DRAFT_KEY)
}

export async function clearComicDraft(): Promise<void> {
  await (await db()).delete('settings', DRAFT_KEY)
}
