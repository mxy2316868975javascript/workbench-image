/** 排期工具：只做本地日期计算和默认分配，不触发任何自动发布。 */
import type { GrowthDraft, GrowthPost, GrowthScheduleItem } from './types.ts'

const TIMES_ONE = ['19:00']
const TIMES_TWO = ['12:30', '19:00']
const TIMES_MANY = ['09:00', '12:30', '16:00', '19:00']

function slotTime(perDay: number, slot: number): string {
  const times = perDay <= 1 ? TIMES_ONE : perDay === 2 ? TIMES_TWO : TIMES_MANY
  return times[slot % times.length] ?? '19:00'
}

/** 起始日期加偏移天数，返回 YYYY-MM-DD；非法输入返回空串。 */
export function addDaysIso(startDate: string, offsetDays: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(startDate)
  if (!match) return ''
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const date = new Date(year, month - 1, day + offsetDays)
  const outYear = date.getFullYear()
  const outMonth = String(date.getMonth() + 1).padStart(2, '0')
  const outDay = String(date.getDate()).padStart(2, '0')
  return `${outYear}-${outMonth}-${outDay}`
}

/** 默认排期：每天 perDay 条，从第 1 天开始顺序分配。 */
export function buildDefaultSchedule(posts: Array<Pick<GrowthPost, 'id'>>, perDay = 1): GrowthScheduleItem[] {
  const safePerDay = Math.min(4, Math.max(1, Math.trunc(perDay) || 1))
  return posts.map((post, index) => ({
    postId: post.id,
    day: Math.floor(index / safePerDay) + 1,
    time: slotTime(safePerDay, index % safePerDay),
  }))
}

export interface GrowthScheduleRow {
  postId: string
  day: number
  date: string
  time: string
  post: GrowthPost | null
}

/** 排期表行：按天和时间排序，附带具体日期，缺帖子的旧条目忽略。 */
export function scheduleRows(draft: GrowthDraft): GrowthScheduleRow[] {
  const postsById = new Map(draft.posts.map((post) => [post.id, post]))
  return draft.schedule
    .map((item) => ({
      postId: item.postId,
      day: item.day,
      date: addDaysIso(draft.startDate, item.day - 1),
      time: item.time,
      post: postsById.get(item.postId) ?? null,
    }))
    .filter((row) => row.post !== null)
    .sort((left, right) => left.day - right.day || left.time.localeCompare(right.time))
}

/** 帖子变化后同步排期：删掉已不存在的帖子，给新帖补到末尾。 */
export function reconcileSchedule(
  schedule: GrowthScheduleItem[],
  posts: Array<Pick<GrowthPost, 'id'>>,
): GrowthScheduleItem[] {
  const postIds = new Set(posts.map((post) => post.id))
  const kept = schedule.filter((item) => postIds.has(item.postId))
  const scheduled = new Set(kept.map((item) => item.postId))
  const missing = posts.filter((post) => !scheduled.has(post.id))
  if (missing.length === 0) return kept
  const lastDay = kept.reduce((max, item) => Math.max(max, item.day), 0)
  const appended = missing.map((post, index) => ({
    postId: post.id,
    day: lastDay + index + 1,
    time: '19:00',
  }))
  return [...kept, ...appended]
}
