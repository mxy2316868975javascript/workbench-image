import type {
  LinkAnalysis,
  LinkCategory,
  LinkCategoryKey,
  LinkComment,
  LinkCommentFlags,
  LinkJokePair,
  LinkRawComment,
  LinkSource,
  LinkStats,
} from './types'
import { platformLabel } from './types.ts'

export const MAX_COMMENTS = 5_000
const MAX_CONTENT = 2_000

const AD_PATTERNS = [
  /专调|中医|门诊|医院|疗程|药/,
  /加微|微信|私信|扫码|联系方式/,
  /门店|活动|优惠|折扣|预存|抵扣|双十一|国补/,
  /招商|加盟|代理|代购|贷款|保险|装修|家电/,
  /卡牌设计|工业建模|动画制作|电商设计|IP形象设计/,
  /曝光.*活人|判定你是活人|不嫌烦/,
]

const CATEGORY_RULES: Array<{ key: LinkCategoryKey; label: string; test: (text: string) => boolean }> = [
  { key: 'ad', label: '广告/引流', test: (text) => isAd(text) },
  {
    key: 'negative',
    label: '吐槽/代际',
    test: (text) => /尬|老梗|好老|老年人|老人|烂梗|生硬|无语|什么玩意|推给我|代沟/.test(text),
  },
  { key: 'ask', label: '求解释', test: (text) => /什么意思|啥意思|没看懂|看不懂|什么梗|啥谐音|求科普|不懂/.test(text) },
  {
    key: 'remix',
    label: '二创/玩梗',
    test: (text) => /小唧唧|jj|鸡鸡|无鸡之谈|你比笔记|更有深意|开车|涩|色/.test(text),
  },
  {
    key: 'debate',
    label: '抬杠/纠错',
    test: (text) => /不是应该|不应该|更有耐心|有限|无限|实心|空心|个字|五个字|错误引导|逻辑/.test(text),
  },
  {
    key: 'chain',
    label: '接龙/出题',
    test: (text) => /什么动物|打三个字|会变成什么|洗衣机|洗衣鸡|僵尸|小兔鸡|什么鸡|什么不会/.test(text),
  },
  { key: 'summary', label: '课代表', test: (text) => /总结|课代表|省流|记一个|全部|收藏/.test(text) },
  {
    key: 'positive',
    label: '捧场',
    test: (text) => /哈哈|笑死|有意思|好冷|可爱|多发|搞笑|幽默|好玩|包袱|喜欢/.test(text),
  },
]

export function isAd(text: string): boolean {
  const value = text.trim()
  if (value.length < 10) return false
  return AD_PATTERNS.some((pattern) => pattern.test(value))
}

function detectFlags(content: string): LinkCommentFlags {
  return {
    emojiOnly: content === '[表情]' || /^(\[表情\])+$/.test(content),
    empty: content === '[空]' || content.length === 0,
    mentionOnly: /^(@[^\s@]+\s*)+$/.test(content),
    ad: isAd(content),
  }
}

function readString(value: unknown, maxLength: number): string {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : ''
}

function readNumber(value: unknown): number {
  const number = Number(value)
  return Number.isFinite(number) ? Math.max(0, Math.trunc(number)) : 0
}

/** 去重、裁剪、补 flags；服务端已经归一化过字段，这里只做客户端防线。 */
export function normalizeComments(raw: LinkRawComment[]): LinkComment[] {
  const map = new Map<string, LinkComment>()
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue
    const id = readString(item.id, 80)
    if (!id || map.has(id)) continue
    const content = readString(item.content, MAX_CONTENT) || '[空]'
    const parentId = readString(item.parentId, 80) || null
    map.set(id, {
      id,
      parentId,
      author: readString(item.author, 80) || '匿名',
      userId: readString(item.userId, 80),
      content,
      likeCount: readNumber(item.likeCount),
      ipLocation: readString(item.ipLocation, 40),
      createdAt: readString(item.createdAt, 40),
      isSub: Boolean(item.isSub || parentId),
      replyCount: readNumber(item.replyCount),
      flags: item.flags ?? detectFlags(content),
    })
    if (map.size >= MAX_COMMENTS) break
  }
  return [...map.values()]
}

export function classifyComment(comment: LinkComment): LinkCategoryKey {
  const text = comment.content
  for (const rule of CATEGORY_RULES) {
    if (rule.test(text)) return rule.key
  }
  return 'other'
}

/** 每条评论只打一个主标签，按规则优先级；examples 取该分类里赞最高的三条。 */
export function classifyComments(comments: LinkComment[]): LinkCategory[] {
  const buckets = new Map<LinkCategoryKey, LinkComment[]>()
  for (const comment of comments) {
    const key = classifyComment(comment)
    const bucket = buckets.get(key)
    if (bucket) bucket.push(comment)
    else buckets.set(key, [comment])
  }

  const categories: LinkCategory[] = CATEGORY_RULES.map((rule) => {
    const bucket = buckets.get(rule.key) ?? []
    const examples = [...bucket]
      .sort((a, b) => b.likeCount - a.likeCount)
      .slice(0, 3)
      .map((comment) => comment.content)
    return { key: rule.key, label: rule.label, count: bucket.length, examples }
  })
  const other = buckets.get('other') ?? []
  categories.push({
    key: 'other',
    label: '其他',
    count: other.length,
    examples: [...other]
      .sort((a, b) => b.likeCount - a.likeCount)
      .slice(0, 3)
      .map((comment) => comment.content),
  })
  return categories
}

function formatDate(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function normalizeDate(value: string): string {
  const text = value.trim()
  if (!text) return ''
  if (/^\d{4}-\d{2}-\d{2}/.test(text)) return text.slice(0, 10)
  if (/^\d{2}-\d{2}$/.test(text)) return `${new Date().getFullYear()}-${text}`
  if (text.startsWith('昨天')) return formatDate(new Date(Date.now() - 86_400_000))
  if (text.startsWith('今天')) return formatDate(new Date())
  const numeric = Number(text)
  if (Number.isFinite(numeric) && numeric > 0) {
    const ms = numeric > 1e12 ? numeric : numeric * 1_000
    return formatDate(new Date(ms))
  }
  return text
}

export function computeStats(
  source: LinkSource | null,
  comments: LinkComment[],
  platformTotal: number | null,
): LinkStats {
  const topLevel = comments.filter((comment) => !comment.isSub).length
  const ipCounts = new Map<string, number>()
  const dateCounts = new Map<string, number>()
  for (const comment of comments) {
    if (comment.ipLocation) ipCounts.set(comment.ipLocation, (ipCounts.get(comment.ipLocation) ?? 0) + 1)
    const date = normalizeDate(comment.createdAt)
    if (date) dateCounts.set(date, (dateCounts.get(date) ?? 0) + 1)
  }

  return {
    visibleTotal: comments.length,
    platformTotal: platformTotal ?? source?.stats.comments ?? null,
    missing:
      platformTotal !== null
        ? Math.max(0, platformTotal - comments.length)
        : source?.stats.comments != null
          ? Math.max(0, source.stats.comments - comments.length)
          : null,
    topLevel,
    replies: comments.length - topLevel,
    topIps: [...ipCounts.entries()]
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 8),
    dateBuckets: [...dateCounts.entries()]
      .map(([date, count]) => ({ date, count }))
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 10),
    topComments: [...comments]
      .filter((comment) => !comment.isSub)
      .sort((a, b) => b.likeCount - a.likeCount)
      .slice(0, 20),
    emojiOnly: comments.filter((comment) => comment.flags.emojiOnly).length,
    empty: comments.filter((comment) => comment.flags.empty).length,
    mentionOnly: comments.filter((comment) => comment.flags.mentionOnly).length,
    adCount: comments.filter((comment) => comment.flags.ad).length,
  }
}

export function buildRuleSummary(source: LinkSource | null, stats: LinkStats, categories: LinkCategory[]): string {
  const parts = [`${platformLabel(source?.platform ?? null)} · ${stats.visibleTotal} 条可见评论`]
  if (stats.platformTotal !== null) {
    parts.push(`平台 ${stats.platformTotal} 条，差 ${stats.missing ?? 0} 条`)
  }
  parts.push(`主评论 ${stats.topLevel}、回复 ${stats.replies}`)
  const active = categories.filter((category) => category.key !== 'other' && category.count > 0)
  if (active.length > 0) {
    parts.push(active.map((category) => `${category.label} ${category.count}`).join('、'))
  }
  const top = stats.topComments[0]
  if (top) {
    const content = top.content.length > 40 ? `${top.content.slice(0, 40)}…` : top.content
    parts.push(`最高赞「${content}」${top.likeCount} 赞`)
  }
  return `${parts.join('；')}。`
}

export interface LinkRuleAnalysis {
  comments: LinkComment[]
  stats: LinkStats
  analysis: LinkAnalysis
}

export interface LinkLlmInsight {
  summary?: string
  jokePairs?: LinkJokePair[]
  insights?: string[]
  model?: string
}

/** 规则分析：先清洗、统计、分类，再把可选的 LLM 结果合并进来。 */
export function analyzeLink(
  source: LinkSource | null,
  rawComments: LinkRawComment[],
  platformTotal: number | null,
  llm?: LinkLlmInsight,
): LinkRuleAnalysis {
  const comments = normalizeComments(rawComments)
  const stats = computeStats(source, comments, platformTotal)
  const categories = classifyComments(comments)
  const jokePairs = llm?.jokePairs ?? []
  const summary = llm?.summary?.trim() || buildRuleSummary(source, stats, categories)
  const analysis: LinkAnalysis = {
    summary,
    jokePairs,
    categories,
    insights: llm?.insights ?? [],
    source: llm ? 'llm' : 'rules',
    model: llm?.model ?? '',
    createdAt: new Date().toISOString(),
  }
  return { comments, stats, analysis }
}
