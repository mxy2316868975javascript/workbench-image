/** 话题标签分层与优化：核心/精准/方法/系列四层，支持系列标签、原笔记标签候选与平台数量约束。 */

import type { LinkSource } from '../link/types.ts'
import { extractJson } from '../openai/extract-json.ts'
import type { PanelBriefItem, PanelCopyInput } from './briefs.ts'

export type TagTier = 'core' | 'niche' | 'method' | 'series'

export const TAG_TIER_ORDER: TagTier[] = ['core', 'niche', 'method', 'series']

export const TAG_TIER_LABELS: Record<TagTier, string> = {
  core: '核心',
  niche: '精准',
  method: '方法',
  series: '系列',
}

export interface TagItem {
  tag: string
  tier: TagTier
  reason: string
  fromSource?: boolean
}

export interface SeriesTags {
  zh: string
  en: string
}

export interface TagPlatformSpec {
  id: string
  label?: string
  language: 'zh' | 'en'
  tagMin: number
  tagMax: number
  hint?: string
}

export interface TagTierRange {
  min: number
  max: number
}

export interface TagTierRules {
  core: TagTierRange
  niche: TagTierRange
  method: TagTierRange
  series: TagTierRange
}

const PLATFORM_TAG_RULES: Record<string, TagTierRules> = {
  xhs: {
    core: { min: 2, max: 3 },
    niche: { min: 3, max: 4 },
    method: { min: 2, max: 3 },
    series: { min: 1, max: 1 },
  },
  douyin: {
    core: { min: 1, max: 2 },
    niche: { min: 2, max: 3 },
    method: { min: 1, max: 2 },
    series: { min: 1, max: 1 },
  },
  kuaishou: {
    core: { min: 1, max: 2 },
    niche: { min: 2, max: 3 },
    method: { min: 1, max: 2 },
    series: { min: 1, max: 1 },
  },
  shipinhao: {
    core: { min: 1, max: 2 },
    niche: { min: 2, max: 3 },
    method: { min: 1, max: 2 },
    series: { min: 1, max: 1 },
  },
  baijiahao: {
    core: { min: 1, max: 2 },
    niche: { min: 1, max: 2 },
    method: { min: 0, max: 1 },
    series: { min: 1, max: 1 },
  },
  toutiao: {
    core: { min: 1, max: 2 },
    niche: { min: 1, max: 2 },
    method: { min: 0, max: 1 },
    series: { min: 1, max: 1 },
  },
  tiktok: {
    core: { min: 1, max: 1 },
    niche: { min: 1, max: 2 },
    method: { min: 1, max: 1 },
    series: { min: 1, max: 1 },
  },
  facebook: {
    core: { min: 1, max: 1 },
    niche: { min: 1, max: 2 },
    method: { min: 1, max: 1 },
    series: { min: 1, max: 1 },
  },
  instagram: {
    core: { min: 2, max: 2 },
    niche: { min: 4, max: 6 },
    method: { min: 2, max: 3 },
    series: { min: 1, max: 1 },
  },
}

const DEFAULT_TAG_RULES: TagTierRules = {
  core: { min: 1, max: 2 },
  niche: { min: 1, max: 2 },
  method: { min: 0, max: 2 },
  series: { min: 1, max: 1 },
}

export function tagTierRules(platformId: string): TagTierRules {
  return PLATFORM_TAG_RULES[platformId] ?? DEFAULT_TAG_RULES
}

export function describeTagTierRules(platformId: string): string {
  const rules = tagTierRules(platformId)
  const part = (tier: TagTier) => {
    const range = rules[tier]
    if (range.min === range.max) return `${TAG_TIER_LABELS[tier]} ${range.min} 个`
    if (range.min === 0) return `${TAG_TIER_LABELS[tier]} 0–${range.max} 个`
    return `${TAG_TIER_LABELS[tier]} ${range.min}–${range.max} 个`
  }
  return TAG_TIER_ORDER.map(part).join('、')
}

const MAX_TAG_CHARS = 30
const GENERIC_SOURCE_TAGS = new Set([
  '日常',
  '分享',
  '生活',
  '记录',
  'vlog',
  '干货',
  '推荐',
  '热门',
  '流量',
  '涨粉',
  '好物',
  '随拍',
  'plog',
])

export function normalizeTag(raw: string, language: 'zh' | 'en' = 'zh'): string {
  const cleaned = raw.trim().replace(/\s+/g, '').replace(/^#+/, '')
  if (!cleaned) return ''
  const value = language === 'en' ? cleaned.toLowerCase() : cleaned
  if (Array.from(value).length > MAX_TAG_CHARS) return ''
  if (language === 'en' && !/^[a-z0-9_]+$/.test(value)) return ''
  return `#${value}`
}

function tagKey(tag: string, language: 'zh' | 'en'): string {
  return language === 'en' ? tag.toLowerCase() : tag
}

function normalizeTier(value: unknown): TagTier | null {
  if (typeof value !== 'string') return null
  const text = value.trim().toLowerCase()
  if (text === 'core' || text === '核心' || text === '主题' || text === '核心词') return 'core'
  if (text === 'niche' || text === '精准' || text === '痛点' || text === '精准词' || text === '人群') return 'niche'
  if (text === 'method' || text === '方法' || text === '结果' || text === '行动' || text === '方法词') return 'method'
  if (text === 'series' || text === '系列' || text === '系列词' || text === '品牌') return 'series'
  return null
}

export function normalizeTagItemsOrder(items: TagItem[]): TagItem[] {
  const rank = new Map(TAG_TIER_ORDER.map((tier, index) => [tier, index]))
  return items
    .map((item, index) => ({ item, index }))
    .sort((a, b) => (rank.get(a.item.tier) ?? 9) - (rank.get(b.item.tier) ?? 9) || a.index - b.index)
    .map(({ item }) => item)
}

export function tagItemsToTags(items: TagItem[]): string[] {
  return items.map((item) => item.tag)
}

/** 旧数据或手动增删时把 tags 与元数据对齐：已有元数据保留，缺的补“原有标签”，被删掉的丢弃。 */
export function syncTagItems(tags: string[], tagItems: TagItem[] | undefined, language: 'zh' | 'en' = 'zh'): TagItem[] {
  const byKey = new Map<string, TagItem>()
  for (const item of tagItems ?? []) {
    const tag = normalizeTag(item.tag, language)
    if (!tag) continue
    const key = tagKey(tag, language)
    if (!byKey.has(key)) {
      byKey.set(key, {
        tag,
        tier: normalizeTier(item.tier) ?? 'niche',
        reason: item.reason?.trim() || '原有标签',
        ...(item.fromSource ? { fromSource: true } : {}),
      })
    }
  }
  const out: TagItem[] = []
  const seen = new Set<string>()
  for (const raw of tags) {
    const tag = normalizeTag(raw, language)
    if (!tag) continue
    const key = tagKey(tag, language)
    if (seen.has(key)) continue
    seen.add(key)
    const existing = byKey.get(key)
    out.push(existing ? { ...existing, tag } : { tag, tier: 'niche', reason: '原有标签' })
  }
  return out
}

export function deriveSeriesTags(copy: PanelCopyInput[], source: LinkSource | null): SeriesTags {
  const clean = (text: string) =>
    text
      .replace(/#[^\s#]+/g, '')
      .replace(/[\s《》「」“”"'‘’【】[\]()（）<>，。！？!?：:；;、,.·~～\-—_/\\|]/g, '')
      .trim()
  const candidates = [source?.title ?? '', copy[0]?.top ?? '', copy[0]?.bottom ?? '']
  let zh = '#心理成长笔记'
  for (const candidate of candidates) {
    const cleaned = clean(candidate)
    const length = Array.from(cleaned).length
    if (length >= 2 && length <= 12) {
      zh = `#${cleaned}`
      break
    }
  }
  return { zh, en: '#psychologytruths' }
}

interface LexiconEntry {
  tag: string
  tier: TagTier
  reason: string
  keywords: string[]
}

const ZH_LEXICON: LexiconEntry[] = [
  {
    tag: '#心理学',
    tier: 'core',
    reason: '核心主题词，覆盖搜索大词',
    keywords: ['心理', '内耗', '情绪', '焦虑'],
  },
  {
    tag: '#情绪管理',
    tier: 'core',
    reason: '搜索大词，贴合情绪主题',
    keywords: ['情绪', '内耗', '焦虑', '委屈'],
  },
  {
    tag: '#内耗',
    tier: 'niche',
    reason: '精准痛点词，对应文案里的内耗状态',
    keywords: ['内耗', '悬着'],
  },
  {
    tag: '#拖延症',
    tier: 'niche',
    reason: '精准人群词，对应拖延与开始困难',
    keywords: ['拖延', '还没开始', '该做的事', '动手'],
  },
  {
    tag: '#焦虑',
    tier: 'niche',
    reason: '痛点情绪词，对应担心与恐惧',
    keywords: ['焦虑', '担心', '恐惧'],
  },
  {
    tag: '#成年人的崩溃',
    tier: 'niche',
    reason: '共鸣场景词，承接情绪积累与崩溃',
    keywords: ['崩溃', '攒出来', '家人', '委屈'],
  },
  {
    tag: '#自我成长',
    tier: 'niche',
    reason: '成长向人群词，扩大触达',
    keywords: ['成长', '改变', '自救', '自己'],
  },
  {
    tag: '#停止内耗',
    tier: 'method',
    reason: '方法结果词，直接对应停止内耗',
    keywords: ['内耗', '停止', '别硬扛'],
  },
  {
    tag: '#先做五分钟',
    tier: 'method',
    reason: '具体方法词，对应五分钟启动法',
    keywords: ['五分钟', '先做', '启动'],
  },
  {
    tag: '#行动力',
    tier: 'method',
    reason: '行动结果词，强化开始行动',
    keywords: ['行动', '动手', '做事'],
  },
  {
    tag: '#情绪稳定',
    tier: 'method',
    reason: '方法结果词，对应情绪排解',
    keywords: ['情绪', '排解', '出口'],
  },
  {
    tag: '#心理科普',
    tier: 'method',
    reason: '科普属性词，补充搜索流量',
    keywords: ['心理学', '真相', '科普'],
  },
]

const EN_LEXICON: LexiconEntry[] = [
  {
    tag: '#psychology',
    tier: 'core',
    reason: 'Broad topic tag matching the psychology theme',
    keywords: ['心理', '内耗', '情绪', '焦虑', 'psychology'],
  },
  {
    tag: '#mentalhealth',
    tier: 'core',
    reason: 'Broad search tag closely related to the topic',
    keywords: ['情绪', '内耗', '焦虑', 'mental', '心理'],
  },
  {
    tag: '#overthinking',
    tier: 'niche',
    reason: 'Specific pain-point tag matching the overthinking state',
    keywords: ['内耗', '悬着', '想太多', 'overthinking'],
  },
  {
    tag: '#procrastination',
    tier: 'niche',
    reason: 'Specific audience tag for procrastination and starting trouble',
    keywords: ['拖延', '还没开始', '该做的事', 'procrastination', '开始'],
  },
  {
    tag: '#anxiety',
    tier: 'niche',
    reason: 'Emotion tag matching worry and fear',
    keywords: ['焦虑', '担心', '恐惧', 'anxiety'],
  },
  {
    tag: '#emotionalhealth',
    tier: 'niche',
    reason: 'Niche tag for emotional buildup and release',
    keywords: ['情绪', '委屈', '崩溃', 'emotion'],
  },
  {
    tag: '#mindset',
    tier: 'niche',
    reason: 'Audience tag for mindset and self-growth readers',
    keywords: ['成长', '改变', '思维', 'mindset'],
  },
  {
    tag: '#stopoverthinking',
    tier: 'method',
    reason: 'Action/result tag for stopping the spiral',
    keywords: ['内耗', '停止', 'overthinking'],
  },
  {
    tag: '#takeaction',
    tier: 'method',
    reason: 'Action tag matching starting and doing',
    keywords: ['行动', '动手', '五分钟', '开始', 'action'],
  },
  {
    tag: '#selfgrowth',
    tier: 'method',
    reason: 'Growth result tag for saving and sharing',
    keywords: ['成长', '自救', '改变', 'growth'],
  },
  {
    tag: '#healingjourney',
    tier: 'method',
    reason: 'Healing tag for emotional recovery content',
    keywords: ['治愈', '疗愈', '松一口气', '出口', 'heal'],
  },
]

const DEFAULT_POOL_ZH: TagItem[] = [
  { tag: '#心理学', tier: 'core', reason: '核心主题词，覆盖搜索大词' },
  { tag: '#情绪管理', tier: 'core', reason: '搜索大词，贴合情绪主题' },
  { tag: '#心理成长', tier: 'core', reason: '核心主题词，覆盖成长人群' },
  { tag: '#内耗', tier: 'niche', reason: '精准痛点词，对应内耗状态' },
  { tag: '#焦虑', tier: 'niche', reason: '痛点情绪词，对应担心与压力' },
  { tag: '#拖延症', tier: 'niche', reason: '精准人群词，对应拖延与开始困难' },
  { tag: '#自我成长', tier: 'niche', reason: '成长向人群词，扩大触达' },
  { tag: '#成年人的崩溃', tier: 'niche', reason: '共鸣场景词，承接情绪积累' },
  { tag: '#停止内耗', tier: 'method', reason: '方法结果词，给出行动方向' },
  { tag: '#情绪调节', tier: 'method', reason: '方法词，对应情绪排解' },
  { tag: '#行动力', tier: 'method', reason: '行动结果词，强化开始行动' },
  { tag: '#心理科普', tier: 'method', reason: '科普属性词，补充搜索流量' },
  { tag: '#情绪稳定', tier: 'method', reason: '方法结果词，对应情绪出口' },
  { tag: '#自我疗愈', tier: 'method', reason: '方法词，对应自我调节' },
]

const DEFAULT_POOL_EN: TagItem[] = [
  { tag: '#psychology', tier: 'core', reason: 'Broad topic tag' },
  { tag: '#mentalhealth', tier: 'core', reason: 'Broad search tag' },
  { tag: '#selfgrowth', tier: 'core', reason: 'Broad growth topic tag' },
  { tag: '#overthinking', tier: 'niche', reason: 'Specific pain-point tag' },
  { tag: '#anxiety', tier: 'niche', reason: 'Emotion tag matching worry' },
  { tag: '#procrastination', tier: 'niche', reason: 'Specific audience tag' },
  { tag: '#emotionalhealth', tier: 'niche', reason: 'Niche emotional health tag' },
  { tag: '#mindset', tier: 'niche', reason: 'Audience tag for mindset readers' },
  { tag: '#stopoverthinking', tier: 'method', reason: 'Action/result tag' },
  { tag: '#takeaction', tier: 'method', reason: 'Action tag' },
  { tag: '#healingjourney', tier: 'method', reason: 'Healing result tag' },
  { tag: '#selfcare', tier: 'method', reason: 'Self-care method tag' },
  { tag: '#mindsetshift', tier: 'method', reason: 'Mindset shift tag' },
  { tag: '#productivity', tier: 'method', reason: 'Productivity method tag' },
]

function defaultPool(language: 'zh' | 'en'): TagItem[] {
  return (language === 'en' ? DEFAULT_POOL_EN : DEFAULT_POOL_ZH).map((item) => ({ ...item }))
}

function contentText(copy: PanelCopyInput[], briefs: PanelBriefItem[] | undefined, source: LinkSource | null): string {
  const parts = [source?.title ?? '', source?.caption ?? '']
  for (const item of copy) parts.push(item.top, item.bottom)
  for (const brief of briefs ?? []) {
    parts.push(brief.top.description, brief.top.expression, brief.top.action, brief.top.gesture)
    parts.push(brief.bottom.description, brief.bottom.expression, brief.bottom.action, brief.bottom.gesture)
  }
  return parts.join(' ')
}

function sourceTagKeys(source: LinkSource | null, language: 'zh' | 'en'): Set<string> {
  const keys = new Set<string>()
  for (const raw of source?.tags ?? []) {
    const tag = normalizeTag(raw, language)
    if (tag) keys.add(tagKey(tag, language))
  }
  return keys
}

export interface NormalizeTagItemOptions {
  language: 'zh' | 'en'
  sourceTags?: Iterable<string>
  seriesTag?: string
  defaultTier?: TagTier
  defaultReason?: string
}

export function normalizeTagItem(value: unknown, options: NormalizeTagItemOptions): TagItem | null {
  let rawTag = ''
  let rawTier: unknown
  let rawReason = ''
  if (typeof value === 'string') {
    rawTag = value
  } else if (value && typeof value === 'object' && !Array.isArray(value)) {
    const record = value as Record<string, unknown>
    rawTag = typeof record.tag === 'string' ? record.tag : typeof record.text === 'string' ? record.text : ''
    rawTier = record.tier
    rawReason = typeof record.reason === 'string' ? record.reason.trim() : ''
  } else {
    return null
  }
  const tag = normalizeTag(rawTag, options.language)
  if (!tag) return null
  const series = options.seriesTag ? normalizeTag(options.seriesTag, options.language) : ''
  const key = tagKey(tag, options.language)
  if (series && key === tagKey(series, options.language)) {
    return {
      tag: series,
      tier: 'series',
      reason: rawReason.slice(0, 60) || '系列标签，多篇内容共用',
    }
  }
  const sourceKeys = new Set<string>()
  for (const raw of options.sourceTags ?? []) {
    const normalized = normalizeTag(raw, options.language)
    if (normalized) sourceKeys.add(tagKey(normalized, options.language))
  }
  const fromSource = sourceKeys.has(key)
  const tier = normalizeTier(rawTier) ?? options.defaultTier ?? 'niche'
  let reason = rawReason.slice(0, 80)
  if (!reason) {
    reason = fromSource ? '原笔记标签，与内容主题相关' : (options.defaultReason ?? `${TAG_TIER_LABELS[tier]}标签`)
  }
  const item: TagItem = { tag, tier: tier === 'series' ? 'series' : tier, reason }
  if (fromSource && item.tier !== 'series') item.fromSource = true
  return item
}

function parseRawTagArray(value: unknown): unknown[] {
  if (Array.isArray(value)) return value
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>
    if (Array.isArray(record.tags)) return record.tags
    if (Array.isArray(record.tagItems)) return record.tagItems
  }
  return []
}

function enforceTagBounds(
  items: TagItem[],
  spec: TagPlatformSpec,
  fillPool: TagItem[],
  language: 'zh' | 'en',
): TagItem[] {
  const out = [...items]
  const seen = new Set(out.map((item) => tagKey(item.tag, language)))
  const removePriority: TagTier[] = ['method', 'niche', 'core']
  while (out.length > spec.tagMax) {
    let removed = false
    for (const tier of removePriority) {
      for (let index = out.length - 1; index >= 0; index -= 1) {
        const item = out[index]
        if (item && item.tier === tier) {
          out.splice(index, 1)
          removed = true
          break
        }
      }
      if (removed) break
    }
    if (!removed) break
  }
  if (out.length < spec.tagMin) {
    for (const item of fillPool) {
      if (out.length >= spec.tagMin) break
      const key = tagKey(item.tag, language)
      if (seen.has(key)) continue
      seen.add(key)
      out.push({ ...item })
    }
  }
  if (out.length < spec.tagMin) {
    for (const item of defaultPool(language)) {
      if (out.length >= spec.tagMin) break
      const key = tagKey(item.tag, language)
      if (seen.has(key)) continue
      seen.add(key)
      out.push({ ...item })
    }
  }
  return out.slice(0, spec.tagMax)
}

export interface NormalizeTagItemsOptions {
  spec: TagPlatformSpec
  seriesTag?: string
  sourceTags?: string[]
  fillPool?: TagItem[]
  /** 是否按 核心→精准→方法→系列 排序，默认 true；手动增删标签时传 false 保留现有顺序。 */
  sort?: boolean
}

export function normalizeTagItems(value: unknown, options: NormalizeTagItemsOptions): TagItem[] {
  const { spec } = options
  const language = spec.language
  const seriesTag = options.seriesTag ? normalizeTag(options.seriesTag, language) : ''
  const items: TagItem[] = []
  const seen = new Set<string>()
  let seriesReason = ''
  const rawList = parseRawTagArray(value)
  for (const raw of rawList) {
    const item = normalizeTagItem(raw, {
      language,
      sourceTags: options.sourceTags,
      seriesTag: seriesTag || undefined,
    })
    if (!item) continue
    const key = tagKey(item.tag, language)
    if (seen.has(key)) continue
    if (item.tier === 'series') {
      if (!seriesReason) seriesReason = item.reason
      if (!seriesTag) {
        // 调用方没提供系列标签时，保留模型给出的系列标签
        seen.add(key)
        items.push(item)
      }
      continue
    }
    seen.add(key)
    items.push(item)
  }
  if (seriesTag) {
    const key = tagKey(seriesTag, language)
    const filtered = items.filter((item) => tagKey(item.tag, language) !== key)
    filtered.push({
      tag: seriesTag,
      tier: 'series',
      reason: seriesReason || '系列标签，多篇内容共用',
    })
    items.length = 0
    items.push(...filtered)
  }
  const fillPool = options.fillPool ?? defaultPool(language)
  const bounded = enforceTagBounds(items, spec, fillPool, language)
  return options.sort === false ? bounded : normalizeTagItemsOrder(bounded)
}

/** 用新系列标签替换指定平台语言组里的系列项；其它标签与元数据保持，超上限时从末尾非核心项裁剪。 */
export function applySeriesTagToCopy(
  copy: { tags: string[]; tagItems?: TagItem[]; language: 'zh' | 'en' },
  spec: TagPlatformSpec,
  seriesTag: string,
): { tags: string[]; tagItems: TagItem[] } {
  const language = copy.language
  const normalizedSeries = normalizeTag(seriesTag, language)
  const baseItems = syncTagItems(copy.tags, copy.tagItems, language)
  if (!normalizedSeries) {
    const items = normalizeTagItemsOrder(baseItems)
    return { tags: tagItemsToTags(items), tagItems: items }
  }
  const seriesKey = tagKey(normalizedSeries, language)
  const existingSeries = baseItems.find((item) => item.tier === 'series')
  const filtered = baseItems.filter((item) => item.tier !== 'series' && tagKey(item.tag, language) !== seriesKey)
  const next: TagItem[] = [
    ...filtered,
    {
      tag: normalizedSeries,
      tier: 'series',
      reason: existingSeries?.reason || '系列标签，多篇内容共用',
    },
  ]
  const bounded = enforceTagBounds(next, spec, defaultPool(language), language)
  const items = normalizeTagItemsOrder(bounded)
  return { tags: tagItemsToTags(items), tagItems: items }
}

export interface FallbackTagInput {
  spec: TagPlatformSpec
  copy: PanelCopyInput[]
  briefs?: PanelBriefItem[]
  source: LinkSource | null
  seriesTag: string
}

/** 本地兜底分层标签：原笔记相关标签 + 内容命中词表 + 平台默认池，按上下限裁剪。 */
export function fallbackTagItems(input: FallbackTagInput): TagItem[] {
  const { spec, copy, source, seriesTag } = input
  const language = spec.language
  const series = normalizeTag(seriesTag, language)
  const text = contentText(copy, input.briefs, source)
  const lexicon = language === 'en' ? EN_LEXICON : ZH_LEXICON
  const items: TagItem[] = []
  const seen = new Set<string>()
  const add = (item: TagItem) => {
    const tag = normalizeTag(item.tag, language)
    if (!tag) return
    const key = tagKey(tag, language)
    if (seen.has(key)) return
    if (item.tier !== 'series' && series && key === tagKey(series, language)) return
    seen.add(key)
    items.push({ ...item, tag })
  }
  const sourceKeys = sourceTagKeys(source, language)
  for (const entry of lexicon) {
    if (!entry.keywords.some((keyword) => text.includes(keyword))) continue
    const item: TagItem = { tag: entry.tag, tier: entry.tier, reason: entry.reason }
    if (sourceKeys.has(tagKey(normalizeTag(entry.tag, language), language))) item.fromSource = true
    add(item)
  }
  for (const raw of source?.tags ?? []) {
    const tag = normalizeTag(raw, language)
    if (!tag) continue
    const cleaned = tag.slice(1)
    if (GENERIC_SOURCE_TAGS.has(cleaned.toLowerCase())) continue
    if (language === 'en' && !/^[a-z0-9_]+$/.test(cleaned)) continue
    const existing = items.find((item) => tagKey(item.tag, language) === tagKey(tag, language))
    if (existing) {
      existing.fromSource = true
      existing.reason = existing.reason || '原笔记标签，与内容主题相关'
      continue
    }
    add({ tag, tier: 'niche', reason: '原笔记标签，与内容主题相关', fromSource: true })
  }
  if (series) add({ tag: series, tier: 'series', reason: '系列标签，多篇内容共用' })
  const fillPool = defaultPool(language)
  const bounded = enforceTagBounds(items, spec, fillPool, language)
  return normalizeTagItemsOrder(bounded)
}

export interface TagOptimizePlatform extends TagPlatformSpec {
  currentTitle?: string
  currentBody?: string
  currentTags?: string[]
}

export interface TagPromptInput {
  specs: TagOptimizePlatform[]
  copy: PanelCopyInput[]
  briefs: PanelBriefItem[]
  source: LinkSource | null
  seriesTags?: Partial<SeriesTags>
}

export function buildTagOptimizationPrompt(input: TagPromptInput): string {
  const languages = new Set(input.specs.map((spec) => spec.language))
  const copyLines = input.copy.map((item) => `#${item.index + 1} 上格：${item.top}\n下格：${item.bottom}`).join('\n')
  const briefLines = input.briefs
    .slice(0, 13)
    .map((item) => {
      const t = item.top
      const b = item.bottom
      return `#${item.index + 1} 上：${t.description}（${t.expression}，${t.action}，${t.gesture}）；下：${b.description}（${b.expression}，${b.action}，${b.gesture}）`
    })
    .join('\n')
  const platformBlocks = input.specs
    .map((spec) => {
      const lines = [
        `- ${spec.id}（${spec.label ?? spec.id}，${spec.language === 'en' ? '英文' : '中文'}，共 ${spec.tagMin}–${spec.tagMax} 个）：${describeTagTierRules(spec.id)}。`,
      ]
      if (spec.hint) lines.push(`  平台要求：${spec.hint}`)
      if (spec.currentTitle) lines.push(`  当前主标题（不要改）：${spec.currentTitle}`)
      if (spec.currentBody) lines.push(`  当前正文（不要改，仅用于对齐标签）：${spec.currentBody.slice(0, 300)}`)
      if (spec.currentTags?.length) lines.push(`  现有标签（可参考）：${spec.currentTags.join(' ')}`)
      return lines.join('\n')
    })
    .join('\n')
  const seriesLines: string[] = []
  if (languages.has('zh')) {
    seriesLines.push(
      `- 中文系列标签（所有中文平台共用）：${input.seriesTags?.zh || '请根据来源标题/内容提炼一个 2–12 字的系列标签'}`,
    )
  }
  if (languages.has('en')) {
    seriesLines.push(
      `- English series hashtag (shared by all English platforms): ${input.seriesTags?.en || 'propose one short lowercase English hashtag'}`,
    )
  }
  const schemaSeries = [languages.has('zh') ? '"zh":"#..."' : '', languages.has('en') ? '"en":"#..."' : '']
    .filter(Boolean)
    .join(',')
  const schemaPlatforms = input.specs
    .map(
      (spec) =>
        `"${spec.id}":{"tags":[{"tag":"#...","tier":"core|niche|method|series","reason":"中文短理由","fromSource":false}]}`,
    )
    .join(',')

  return `你是资深自媒体运营，请只优化话题标签，不要改写标题和正文。

内容信息：
- 来源标题：${input.source?.title || '（无）'}
- 来源正文：${input.source?.caption?.slice(0, 600) || '（无）'}
- 原笔记标签：${input.source?.tags?.length ? input.source.tags.join('、') : '（无）'}
- 两格文案：
${copyLines}
- 分镜关键词：
${briefLines.slice(0, 1200)}

系列标签：
${seriesLines.join('\n')}
要求：每个平台必须且只包含 1 个该语言的系列标签，层级为 series，tag 与上方系列标签一致；如果已有系列标签就沿用，不要更换。

平台与标签分层要求：
${platformBlocks}

通用规则：
- tier 只能是 core（核心：主题/搜索大词）、niche（精准：痛点/情绪/人群词）、method（方法：方法/行动/结果词）、series（系列标签）。
- 每个平台按上面的层级数量给出标签，总数必须在平台 tagMin–tagMax 内；系列标签排最后。
- 原笔记标签只保留与当前内容相关、适合该平台的，保留时写 "fromSource": true；过泛词（日常/分享/生活/干货等）不要保留。
- reason 用中文写 8–24 字，说明为什么选这个标签及它对应的内容点。
- 标签必须以 # 开头、不含空格；中文平台用中文标签，英文平台只用小写英文标签。
- 避免诊断/治疗承诺词（如抑郁症、治愈率、包治）和与内容无关的热词，不要堆砌泛标签。
- 标签必须与上面每个平台的主标题、正文和两格文案一致，不要编造内容里没有的主题。
- 只能输出 JSON，不要 Markdown 代码块、不要解释：
{"seriesTags":{${schemaSeries}},"platforms":{${schemaPlatforms}}}
`
}

export interface TagOptimizeContext {
  copy: PanelCopyInput[]
  briefs: PanelBriefItem[]
  source: LinkSource | null
  currentSeries?: Partial<SeriesTags>
}

export interface TagPlatformOptimizeResult {
  tags: string[]
  tagItems: TagItem[]
  seriesTag: string
}

export interface ParsedTagResponse {
  platforms: Record<string, TagPlatformOptimizeResult>
  seriesTags: Partial<SeriesTags>
}

/** 解析标签优化 JSON：每个平台规范化分层标签、固定系列标签、补齐上下限；缺平台回退本地规则。 */
export function parseTagResponse(
  raw: string,
  specs: TagPlatformSpec[],
  context: TagOptimizeContext,
): ParsedTagResponse {
  const data = extractJson(raw, '话题标签')
  const root = data && typeof data === 'object' && !Array.isArray(data) ? (data as Record<string, unknown>) : {}
  const rawPlatforms =
    root.platforms && typeof root.platforms === 'object' && !Array.isArray(root.platforms)
      ? (root.platforms as Record<string, unknown>)
      : root
  const rawSeries =
    root.seriesTags && typeof root.seriesTags === 'object' && !Array.isArray(root.seriesTags)
      ? (root.seriesTags as Record<string, unknown>)
      : root.seriesTag && typeof root.seriesTag === 'object' && !Array.isArray(root.seriesTag)
        ? (root.seriesTag as Record<string, unknown>)
        : {}
  const derived = deriveSeriesTags(context.copy, context.source)
  const languages = new Set(specs.map((spec) => spec.language))
  const seriesTags: Partial<SeriesTags> = {}
  for (const language of languages) {
    const current = context.currentSeries?.[language]
    const currentNormalized = current ? normalizeTag(current, language) : ''
    const responseValue = typeof rawSeries[language] === 'string' ? (rawSeries[language] as string) : ''
    const responseNormalized = normalizeTag(responseValue, language)
    const resolved = currentNormalized || responseNormalized || derived[language]
    seriesTags[language] = resolved
  }
  const platforms: Record<string, TagPlatformOptimizeResult> = {}
  for (const spec of specs) {
    const language = spec.language
    const seriesTag = seriesTags[language] ?? deriveSeriesTags(context.copy, context.source)[language]
    const fillPool = fallbackTagItems({
      spec,
      copy: context.copy,
      briefs: context.briefs,
      source: context.source,
      seriesTag,
    })
    const rawEntry = rawPlatforms[spec.id]
    const tagItems = normalizeTagItems(rawEntry, {
      spec,
      seriesTag,
      sourceTags: context.source?.tags ?? [],
      fillPool,
    })
    platforms[spec.id] = { tags: tagItemsToTags(tagItems), tagItems, seriesTag }
  }
  return { platforms, seriesTags }
}
