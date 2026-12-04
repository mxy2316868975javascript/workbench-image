/**
 * 图文状态机：按 PostStatus 的顺序推进，允许 blocked 进出，
 * 修改已 approved / exported 的内容会退回 qa_pending。
 */

import type { ContentPost, PostStatus } from '../types.ts'

/** 正常生产链；blocked 不在主链上，单独处理。 */
export const POST_STATUS_FLOW: readonly PostStatus[] = [
  'draft',
  'script_ready',
  'planned',
  'spec_ready',
  'rendered',
  'qa_pending',
  'approved',
  'exported',
]

const ALL_POST_STATUSES: readonly PostStatus[] = [...POST_STATUS_FLOW, 'blocked']

function isPostStatus(value: unknown): value is PostStatus {
  return typeof value === 'string' && (ALL_POST_STATUSES as readonly string[]).includes(value)
}

function nowOrFallback(now: number | undefined): number {
  return typeof now === 'number' && Number.isFinite(now) ? now : Date.now()
}

/** 主链上的下一步；exported 和 blocked 没有下一步。 */
export function nextPostStatus(status: PostStatus): PostStatus | null {
  const index = POST_STATUS_FLOW.indexOf(status)
  if (index < 0 || index >= POST_STATUS_FLOW.length - 1) return null
  return POST_STATUS_FLOW[index + 1] ?? null
}

/** 是否允许从 from 迁移到 to。 */
export function canTransition(from: PostStatus, to: PostStatus): boolean {
  if (!isPostStatus(from) || !isPostStatus(to)) return false
  if (from === to) return true
  if (from === 'blocked') return to !== 'blocked'
  if (to === 'blocked') return true
  if (nextPostStatus(from) === to) return true
  // 修改已审核通过或已导出的内容，需要重新走 QA。
  if ((from === 'approved' || from === 'exported') && to === 'qa_pending') return true
  return false
}

/** 迁移状态；非法迁移直接抛错，避免静默改状态。 */
export function transitionPost(post: ContentPost, to: PostStatus, now?: number): ContentPost {
  if (!isPostStatus(to)) throw new Error(`未知的图文状态：${String(to)}`)
  if (post.status === to) return post
  if (!canTransition(post.status, to)) {
    throw new Error(`不能从 ${post.status} 迁移到 ${to}`)
  }
  return {
    ...post,
    status: to,
    updatedAt: nowOrFallback(now),
  }
}

/** 内容被修改：版本加一；approved / exported 退回 qa_pending。 */
export function markPostEdited(post: ContentPost, now?: number): ContentPost {
  const needsQa = post.status === 'approved' || post.status === 'exported'
  return {
    ...post,
    status: needsQa ? 'qa_pending' : post.status,
    version: post.version + 1,
    updatedAt: nowOrFallback(now),
  }
}
