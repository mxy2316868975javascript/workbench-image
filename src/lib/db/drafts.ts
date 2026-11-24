import type { ComposerDraft } from '../types'
import { getDB } from './core'

export const COMPOSER_DRAFT_KEY = 'composer'

export async function getComposerDraft(): Promise<ComposerDraft | undefined> {
  const db = await getDB()
  return db.get('drafts', COMPOSER_DRAFT_KEY)
}

export async function putComposerDraft(draft: ComposerDraft): Promise<void> {
  const db = await getDB()
  await db.put('drafts', draft, COMPOSER_DRAFT_KEY)
}

export async function deleteComposerDraft(): Promise<void> {
  const db = await getDB()
  await db.delete('drafts', COMPOSER_DRAFT_KEY)
}
