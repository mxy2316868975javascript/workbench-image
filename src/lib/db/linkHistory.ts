import type { LinkProjectRecord } from './types'

/** 保存后并入历史：同 id 替换，按更新时间倒序，和 listLinkProjects 的排序规则保持一致。 */
export function upsertLinkHistory(history: LinkProjectRecord[], record: LinkProjectRecord): LinkProjectRecord[] {
  const next = history.filter((item) => item.id !== record.id)
  next.push(record)
  next.sort((a, b) => b.updatedAt - a.updatedAt)
  return next
}
