import { type ComicDraft, sanitizeComicDraft } from '../comic'
import { getDB } from './core'

const DRAFT_KEY = 'comic-draft-v1'
const POSITION_KEY = 'comic-position-v1'

export interface ComicPosition {
  tab: 'script' | 'canvas'
  pageId: string
}

export async function loadComicDraft(): Promise<ComicDraft | null> {
  try {
    return sanitizeComicDraft(await (await getDB()).get('settings', DRAFT_KEY))
  } catch (error) {
    console.warn('[comic] 读取草稿失败', error)
    return null
  }
}

/** 位置与草稿属于同一个快照；不能把读取失败当作首次使用再覆盖旧稿。 */
export async function loadComicWorkspace() {
  const tx = (await getDB()).transaction('settings')
  const [raw, cursor] = await Promise.all([tx.store.get(DRAFT_KEY), tx.store.get(POSITION_KEY), tx.done])
  const draft = sanitizeComicDraft(raw)
  if (raw != null && !draft) throw new Error('草稿格式无法识别，原稿未改动')
  const position =
    cursor &&
    typeof cursor === 'object' &&
    'tab' in cursor &&
    'pageId' in cursor &&
    (cursor.tab === 'script' || cursor.tab === 'canvas') &&
    typeof cursor.pageId === 'string'
      ? ({ tab: cursor.tab, pageId: cursor.pageId } as ComicPosition)
      : null
  return { draft, position }
}

export async function saveComicDraft(draft: ComicDraft, position?: ComicPosition): Promise<void> {
  const tx = (await getDB()).transaction('settings', 'readwrite')
  await Promise.all([tx.store.put(draft, DRAFT_KEY), position && tx.store.put(position, POSITION_KEY), tx.done])
}

export async function clearComicDraft(): Promise<void> {
  const tx = (await getDB()).transaction('settings', 'readwrite')
  await Promise.all([tx.store.delete(DRAFT_KEY), tx.store.delete(POSITION_KEY), tx.done])
}
