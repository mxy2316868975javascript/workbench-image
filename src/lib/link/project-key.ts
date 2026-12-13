/** 链接项目的唯一键与重复项挑选：同一平台、同一作品归到一个项目。 */
import type { LinkPlatform } from './types'

export interface ProjectKeyInput {
  platform: LinkPlatform | null
  contentId?: string
  resolvedUrl?: string
  url: string
}

const TRACKING_PARAMS = new Set([
  'xsec_token',
  'xsec_source',
  'share_token',
  'share_source',
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'is_from_webapp',
  'sender_device',
  'web_id',
  'from',
])

/** 去掉 hash、追踪参数和尾斜杠，用于没有 contentId 时比较链接。 */
export function normalizeLinkUrl(value: string): string {
  const text = String(value ?? '').trim()
  if (!text) return ''
  try {
    const parsed = new URL(text)
    parsed.hash = ''
    for (const key of [...parsed.searchParams.keys()]) {
      if (TRACKING_PARAMS.has(key)) parsed.searchParams.delete(key)
    }
    const search = parsed.searchParams.toString()
    const path = parsed.pathname.replace(/\/+$/, '')
    return `${parsed.origin}${path}${search ? `?${search}` : ''}`
  } catch {
    return text
  }
}

export function linkProjectKey(input: ProjectKeyInput): string {
  const platform = input.platform ?? 'unknown'
  const contentId = input.contentId?.trim()
  if (contentId) return `${platform}:${contentId}`
  const resolved = normalizeLinkUrl(input.resolvedUrl ?? '')
  if (resolved) return `${platform}:${resolved}`
  return `${platform}:${normalizeLinkUrl(input.url)}`
}

export interface ProjectRecordLike {
  id: string
  updatedAt: number
  createdAt: number
  draft: {
    platform: LinkPlatform | null
    url: string
    source: {
      platform: LinkPlatform
      contentId?: string
      resolvedUrl?: string
      title?: string
      imageUrls?: string[]
    } | null
    noteContent?: unknown
    analysis?: unknown
    translation?: unknown
    imagePlan?: unknown[]
    enImagePlan?: unknown[]
  }
}

export function projectKeyOfRecord(record: ProjectRecordLike): string {
  const source = record.draft.source
  return linkProjectKey({
    platform: source?.platform ?? record.draft.platform,
    contentId: source?.contentId,
    resolvedUrl: source?.resolvedUrl,
    url: source?.resolvedUrl || record.draft.url,
  })
}

function completeness(record: ProjectRecordLike): number {
  const source = record.draft.source
  return (source?.title ? 1 : 0) + (source?.imageUrls?.length ?? 0)
}

/** 空项目不应该覆盖已经有内容的项目。 */
function contentScore(record: ProjectRecordLike): number {
  const draft = record.draft
  return (
    (draft.source ? 4 : 0) +
    (draft.noteContent ? 2 : 0) +
    (draft.analysis ? 1 : 0) +
    (draft.translation ? 1 : 0) +
    ((draft.imagePlan?.length ?? 0) > 0 ? 1 : 0) +
    ((draft.enImagePlan?.length ?? 0) > 0 ? 1 : 0)
  )
}

export interface LinkProjectTargetDraft {
  id: string
  createdAt: string
  projectName: string
  url: string
  source: { resolvedUrl?: string; url?: string } | null
  noteContent?: unknown
  imagePlan?: unknown[]
  enImagePlan?: unknown[]
}

export interface LinkProjectTargetRecord {
  id: string
  draft: {
    createdAt: string
    projectName: string
    url: string
    source: { resolvedUrl?: string } | null
  }
}

export interface LinkProjectTarget {
  id: string
  createdAt: string
  projectName: string
  /** 命中已有历史记录时不要用空草稿覆盖它 */
  fromHistory: boolean
}

/**
 * 抓取前决定项目 id：URL 没变就复用当前项目；换了链接先找同 URL 的历史项目，
 * 找不到才新建。抓取完成后的 contentId 命中仍由 finishJob 兜底。
 */
export function resolveLinkProjectTarget(input: {
  draft: LinkProjectTargetDraft
  url: string
  history: LinkProjectTargetRecord[]
}): LinkProjectTarget {
  const nextUrl = normalizeLinkUrl(input.url)
  const currentUrl = normalizeLinkUrl(input.draft.source?.resolvedUrl || input.draft.url)
  const hasContent = Boolean(
    input.draft.source ||
      input.draft.noteContent ||
      (input.draft.imagePlan?.length ?? 0) > 0 ||
      (input.draft.enImagePlan?.length ?? 0) > 0,
  )
  if (!nextUrl || (hasContent && currentUrl && nextUrl === currentUrl)) {
    return {
      id: input.draft.id,
      createdAt: input.draft.createdAt,
      projectName: input.draft.projectName,
      fromHistory: false,
    }
  }
  const hit = input.history.find((record) => {
    const urls = [record.draft.url, record.draft.source?.resolvedUrl]
      .filter((value): value is string => Boolean(value))
      .map((value) => normalizeLinkUrl(value))
    return urls.includes(nextUrl)
  })
  if (hit) {
    return {
      id: hit.id,
      createdAt: hit.draft.createdAt,
      projectName: hit.draft.projectName,
      fromHistory: true,
    }
  }
  if (hasContent) {
    return {
      id: crypto.randomUUID(),
      createdAt: new Date().toISOString(),
      projectName: '',
      fromHistory: false,
    }
  }
  return {
    id: input.draft.id,
    createdAt: input.draft.createdAt,
    projectName: input.draft.projectName,
    fromHistory: false,
  }
}

/** 同一项目优先留内容更完整的一条，同分再留最新；空项目直接删掉，不参与分组。 */
export function pickProjectWinners<T extends ProjectRecordLike>(records: T[]): { keep: T[]; remove: T[] } {
  const keep: T[] = []
  const remove: T[] = []
  const groups = new Map<string, T[]>()
  for (const record of records) {
    if (contentScore(record) === 0) {
      remove.push(record)
      continue
    }
    const key = projectKeyOfRecord(record)
    const list = groups.get(key)
    if (list) list.push(record)
    else groups.set(key, [record])
  }
  for (const list of groups.values()) {
    const sorted = [...list].sort((a, b) => {
      const score = contentScore(b) - contentScore(a)
      if (score !== 0) return score
      if (b.updatedAt !== a.updatedAt) return b.updatedAt - a.updatedAt
      const extra = completeness(b) - completeness(a)
      if (extra !== 0) return extra
      return a.createdAt - b.createdAt
    })
    const [winner, ...rest] = sorted
    if (winner) keep.push(winner)
    remove.push(...rest)
  }
  return { keep, remove }
}
