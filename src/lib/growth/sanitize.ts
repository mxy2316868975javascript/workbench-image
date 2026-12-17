/** 读取旧草稿或损坏记录时的清洗：缺字段补默认值，运行态 generating 恢复成 idle。 */
import type { TextVerifyResult } from '../link/text-compare.ts'
import {
  createGrowthDraft,
  GROWTH_MONETIZATION_KINDS,
  GROWTH_SCHEMA_VERSION,
  type GrowthAccountPlan,
  type GrowthDraft,
  type GrowthImageStatus,
  type GrowthLanguage,
  type GrowthMaintenancePlan,
  type GrowthMonetizationKind,
  type GrowthMonetizationOption,
  type GrowthMonetizationPlan,
  type GrowthNicheBrief,
  type GrowthPost,
  type GrowthReference,
  type GrowthReferenceAnalysis,
  type GrowthScheduleItem,
} from './types.ts'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function readString(value: unknown, maxLength: number, fallback = ''): string {
  return typeof value === 'string' ? value.slice(0, maxLength) : fallback
}

function readStringArray(value: unknown, maxItems: number, maxLength: number): string[] {
  return Array.isArray(value)
    ? value
        .filter((item): item is string => typeof item === 'string')
        .map((item) => item.trim().slice(0, maxLength))
        .filter(Boolean)
        .slice(0, maxItems)
    : []
}

function readImageStatus(value: unknown): GrowthImageStatus {
  // generating 是内存态，刷新或崩溃后不应继续显示“生成中”。
  return value === 'done' || value === 'error' ? value : 'idle'
}

function sanitizeNicheBrief(value: unknown): GrowthNicheBrief | null {
  if (!isRecord(value)) return null
  return {
    niche: readString(value.niche, 120),
    audience: readString(value.audience, 400),
    pillars: readStringArray(value.pillars, 6, 120),
    keywords: readStringArray(value.keywords, 12, 80),
    positioning: readString(value.positioning, 500),
  }
}

function sanitizeAccount(value: unknown): GrowthAccountPlan | null {
  if (!isRecord(value)) return null
  return {
    displayName: readString(value.displayName, 120),
    username: readString(value.username, 60).replace(/^@+/, ''),
    bio: readString(value.bio, 400),
    logoPrompt: readString(value.logoPrompt, 800),
  }
}

function sanitizeAnalysis(value: unknown): GrowthReferenceAnalysis | null {
  if (!isRecord(value)) return null
  return {
    hook: readString(value.hook, 300),
    painPoint: readString(value.painPoint, 400),
    structure: readStringArray(value.structure, 10, 200),
    cta: readString(value.cta, 300),
    whyViral: readStringArray(value.whyViral, 10, 300),
  }
}

function sanitizeReference(value: unknown): GrowthReference | null {
  if (!isRecord(value)) return null
  const id = readString(value.id, 80)
  const text = readString(value.text, 8_000)
  if (!id || !text.trim()) return null
  return {
    id,
    text,
    url: readString(value.url, 1_000),
    note: readString(value.note, 1_000),
    analysis: sanitizeAnalysis(value.analysis),
  }
}

function sanitizeImageCheck(value: unknown): TextVerifyResult | null {
  if (!isRecord(value)) return null
  const mismatched = Array.isArray(value.mismatched)
    ? value.mismatched
        .filter(isRecord)
        .map((item) => ({
          expected: readString(item.expected, 400),
          actual: readString(item.actual, 400),
        }))
        .filter((item) => item.expected || item.actual)
        .slice(0, 20)
    : []
  return {
    matched: value.matched === true,
    missing: readStringArray(value.missing, 20, 400),
    extra: readStringArray(value.extra, 20, 400),
    mismatched,
  }
}

function sanitizePost(value: unknown): GrowthPost | null {
  if (!isRecord(value)) return null
  const id = readString(value.id, 80)
  const caption = readString(value.caption, 4_000)
  if (!id || !caption.trim()) return null
  const hook = readString(value.hook, 400)
  const imageStatus = readImageStatus(value.imageStatus)
  return {
    id,
    referenceId: readString(value.referenceId, 80) || null,
    hook,
    caption,
    tags: readStringArray(value.tags, 12, 80),
    cta: readString(value.cta, 300),
    imagePrompt: readString(value.imagePrompt, 2_000),
    imageTitle: readString(value.imageTitle, 120) || hook,
    imageSubtitle: readString(value.imageSubtitle, 240),
    imagePoints: readStringArray(value.imagePoints, 5, 200),
    imageId: imageStatus === 'done' ? readString(value.imageId, 80) || null : null,
    imageStatus,
    imageError: imageStatus === 'error' ? readString(value.imageError, 400) || null : null,
    imageCheck: imageStatus === 'done' ? sanitizeImageCheck(value.imageCheck) : null,
    contentVersion: readString(value.contentVersion, 80),
  }
}

function sanitizeScheduleItem(value: unknown): GrowthScheduleItem | null {
  if (!isRecord(value)) return null
  const postId = readString(value.postId, 80)
  const day = Number(value.day)
  const time = readString(value.time, 5)
  if (!postId || !Number.isFinite(day) || day < 1) return null
  return {
    postId,
    day: Math.min(30, Math.trunc(day)),
    time: /^\d{2}:\d{2}$/.test(time) ? time : '19:00',
  }
}

function sanitizeMaintenance(value: unknown): GrowthMaintenancePlan | null {
  if (!isRecord(value)) return null
  const replies = Array.isArray(value.replies)
    ? value.replies
        .filter(isRecord)
        .map((item) => ({
          scenario: readString(item.scenario, 200),
          reply: readString(item.reply, 600),
        }))
        .filter((item) => item.scenario && item.reply)
        .slice(0, 10)
    : []
  const checklist = readStringArray(value.checklist, 12, 240)
  if (replies.length === 0 && checklist.length === 0) return null
  return { replies, checklist }
}

function sanitizeMonetization(value: unknown): GrowthMonetizationPlan | null {
  if (!isRecord(value)) return null
  const options: GrowthMonetizationOption[] = []
  if (Array.isArray(value.options)) {
    for (const item of value.options.slice(0, 6)) {
      if (!isRecord(item)) continue
      const kind = item.kind
      if (typeof kind !== 'string' || !GROWTH_MONETIZATION_KINDS.includes(kind as GrowthMonetizationKind)) continue
      options.push({
        kind: kind as GrowthMonetizationKind,
        title: readString(item.title, 160),
        firstStep: readString(item.firstStep, 400),
        notes: readString(item.notes, 600),
      })
    }
  }
  if (options.length === 0) return null
  const rawSelected = value.selectedKind
  const selectedKind =
    typeof rawSelected === 'string' && GROWTH_MONETIZATION_KINDS.includes(rawSelected as GrowthMonetizationKind)
      ? (rawSelected as GrowthMonetizationKind)
      : null
  return { options, selectedKind }
}

export function sanitizeGrowthDraft(value: unknown): GrowthDraft {
  const fallback = createGrowthDraft()
  if (!isRecord(value)) return fallback

  const references: GrowthReference[] = []
  const seenRefs = new Set<string>()
  if (Array.isArray(value.references)) {
    for (const item of value.references.slice(0, 30)) {
      const reference = sanitizeReference(item)
      if (!reference || seenRefs.has(reference.id)) continue
      seenRefs.add(reference.id)
      references.push(reference)
    }
  }

  const posts: GrowthPost[] = []
  const seenPosts = new Set<string>()
  if (Array.isArray(value.posts)) {
    for (const item of value.posts.slice(0, 40)) {
      const post = sanitizePost(item)
      if (!post || seenPosts.has(post.id)) continue
      seenPosts.add(post.id)
      posts.push(post)
    }
  }

  const postIds = new Set(posts.map((post) => post.id))
  const schedule: GrowthScheduleItem[] = []
  const seenSchedule = new Set<string>()
  if (Array.isArray(value.schedule)) {
    for (const item of value.schedule.slice(0, 80)) {
      const row = sanitizeScheduleItem(item)
      if (!row || !postIds.has(row.postId) || seenSchedule.has(row.postId)) continue
      seenSchedule.add(row.postId)
      schedule.push(row)
    }
  }

  const language: GrowthLanguage = value.language === 'zh' ? 'zh' : 'en'
  const rawCount = Number(value.postCount)
  const postCount = Number.isFinite(rawCount) ? Math.min(30, Math.max(1, Math.trunc(rawCount))) : fallback.postCount
  const createdAt = typeof value.createdAt === 'number' ? value.createdAt : fallback.createdAt
  const updatedAt = typeof value.updatedAt === 'number' ? value.updatedAt : createdAt
  const logoStatus = readImageStatus(value.logoStatus)

  return {
    id: readString(value.id, 80) || fallback.id,
    title: readString(value.title, 120),
    schemaVersion: GROWTH_SCHEMA_VERSION,
    createdAt,
    updatedAt,
    language,
    nicheInput: readString(value.nicheInput, 200),
    nicheBrief: sanitizeNicheBrief(value.nicheBrief),
    nicheVersion: readString(value.nicheVersion, 80),
    nicheConfirmedVersion: readString(value.nicheConfirmedVersion, 80),
    account: sanitizeAccount(value.account),
    accountVersion: readString(value.accountVersion, 80),
    accountConfirmedVersion: readString(value.accountConfirmedVersion, 80),
    logoImageId: logoStatus === 'done' ? readString(value.logoImageId, 80) || null : null,
    logoStatus,
    logoError: logoStatus === 'error' ? readString(value.logoError, 400) || null : null,
    references,
    researchSummary: readStringArray(value.researchSummary, 12, 400),
    researchVersion: readString(value.researchVersion, 80),
    researchConfirmedVersion: readString(value.researchConfirmedVersion, 80),
    postCount,
    posts,
    confirmedContentVersion: readString(value.confirmedContentVersion, 80),
    startDate: /^\d{4}-\d{2}-\d{2}$/.test(readString(value.startDate, 10))
      ? readString(value.startDate, 10)
      : fallback.startDate,
    schedule,
    maintenance: sanitizeMaintenance(value.maintenance),
    maintenanceVersion: readString(value.maintenanceVersion, 80),
    monetization: sanitizeMonetization(value.monetization),
    monetizationVersion: readString(value.monetizationVersion, 80),
  }
}
