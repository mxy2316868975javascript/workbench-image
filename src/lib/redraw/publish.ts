/** 9 平台自媒体发布文案：标题候选、主标题、正文、话题标签，外加点击率封面方案。 */

import { ENDPOINTS, isEndpointConfigured } from '../endpoints.ts'
import { messageOf } from '../errors.ts'
import type { LinkSource } from '../link/types.ts'
import { extractJson } from '../openai/extract-json.ts'
import type { PanelBriefItem, PanelCopyInput } from './briefs.ts'
import { type RedrawSeriesPlan, seriesPlanSummary } from './series-plan.ts'
import {
  buildTagOptimizationPrompt,
  deriveSeriesTags,
  describeTagTierRules,
  fallbackTagItems,
  normalizeTag,
  normalizeTagItems,
  parseTagResponse,
  type SeriesTags,
  TAG_TIER_LABELS,
  TAG_TIER_ORDER,
  type TagItem,
  type TagOptimizePlatform,
  tagItemsToTags,
} from './tags.ts'
import { REDRAW_COVER } from './template.ts'

export type PublishPlatformId =
  | 'xhs'
  | 'douyin'
  | 'kuaishou'
  | 'shipinhao'
  | 'baijiahao'
  | 'toutiao'
  | 'tiktok'
  | 'facebook'
  | 'instagram'

export interface PublishPlatformSpec {
  id: PublishPlatformId
  label: string
  language: 'zh' | 'en'
  titleMax: number
  bodyMin: number
  bodyMax: number
  tagMin: number
  tagMax: number
  hint: string
}

export const PUBLISH_PLATFORMS: PublishPlatformSpec[] = [
  {
    id: 'xhs',
    label: '小红书',
    language: 'zh',
    titleMax: 20,
    bodyMin: 150,
    bodyMax: 300,
    tagMin: 3,
    tagMax: 3,
    hint: '标题 ≤20 字，前 6 个字抛反常识、痛点或结果；正文 150–300 字；标签固定 3 个（核心 1 + 方法 1 + 系列 1）。',
  },
  {
    id: 'douyin',
    label: '抖音',
    language: 'zh',
    titleMax: 30,
    bodyMin: 80,
    bodyMax: 200,
    tagMin: 3,
    tagMax: 3,
    hint: '标题 ≤30 字，强钩子、口语、冲突感；标签固定 3 个（核心 1 + 方法 1 + 系列 1）。',
  },
  {
    id: 'kuaishou',
    label: '快手',
    language: 'zh',
    titleMax: 30,
    bodyMin: 80,
    bodyMax: 200,
    tagMin: 3,
    tagMax: 3,
    hint: '标题 ≤30 字，接地气、生活化、直给；标签固定 3 个（核心 1 + 方法 1 + 系列 1）。',
  },
  {
    id: 'shipinhao',
    label: '视频号',
    language: 'zh',
    titleMax: 16,
    bodyMin: 100,
    bodyMax: 250,
    tagMin: 3,
    tagMax: 3,
    hint: '标题 ≤16 字，熟人社交、共鸣与正向价值；标签固定 3 个（核心 1 + 方法 1 + 系列 1）。',
  },
  {
    id: 'baijiahao',
    label: '百家号',
    language: 'zh',
    titleMax: 30,
    bodyMin: 200,
    bodyMax: 400,
    tagMin: 3,
    tagMax: 3,
    hint: '标题 ≤30 字，信息量足、观点清晰、利于搜索；标签固定 3 个（核心 1 + 方法 1 + 系列 1）。',
  },
  {
    id: 'toutiao',
    label: '今日头条',
    language: 'zh',
    titleMax: 30,
    bodyMin: 200,
    bodyMax: 400,
    tagMin: 3,
    tagMax: 3,
    hint: '标题 ≤30 字，悬念、冲突、信息增量；标签固定 3 个（核心 1 + 方法 1 + 系列 1）。',
  },
  {
    id: 'tiktok',
    label: 'TikTok',
    language: 'en',
    titleMax: 150,
    bodyMin: 60,
    bodyMax: 150,
    tagMin: 3,
    tagMax: 3,
    hint: 'English caption ≤150 chars, hook in the first 3–5 words; exactly 3 hashtags: 1 core + 1 method + 1 series.',
  },
  {
    id: 'facebook',
    label: 'Facebook',
    language: 'en',
    titleMax: 120,
    bodyMin: 150,
    bodyMax: 300,
    tagMin: 3,
    tagMax: 3,
    hint: 'English post 150–300 chars; exactly 3 hashtags: 1 core + 1 method + 1 series.',
  },
  {
    id: 'instagram',
    label: 'Instagram',
    language: 'en',
    titleMax: 80,
    bodyMin: 150,
    bodyMax: 400,
    tagMin: 3,
    tagMax: 3,
    hint: 'English caption 150–400 chars; exactly 3 hashtags: 1 core + 1 method + 1 series.',
  },
]

export const PUBLISH_PLATFORM_IDS: PublishPlatformId[] = PUBLISH_PLATFORMS.map((item) => item.id)
export const DOMESTIC_PLATFORM_IDS: PublishPlatformId[] = PUBLISH_PLATFORMS.filter(
  (item) => item.language === 'zh',
).map((item) => item.id)
export const OVERSEAS_PLATFORM_IDS: PublishPlatformId[] = PUBLISH_PLATFORMS.filter(
  (item) => item.language === 'en',
).map((item) => item.id)

export function platformSpec(id: PublishPlatformId): PublishPlatformSpec {
  return PUBLISH_PLATFORMS.find((item) => item.id === id) ?? (PUBLISH_PLATFORMS[0] as PublishPlatformSpec)
}

export interface TitleCandidate {
  text: string
  type: string
  reason: string
  score: number
}

export interface PlatformCopy {
  platform: PublishPlatformId
  language: 'zh' | 'en'
  titles: TitleCandidate[]
  primaryTitle: string
  body: string
  tags: string[]
  tagItems?: TagItem[]
}

export interface CoverPlan {
  title: string
  expression: string
  action: string
  gesture: string
  props: string[]
  composition: string
  scene: string
  lighting: string
  layers: string
  staging: string
  /** 封面情绪节拍与视线目标 */
  emotionBeat?: string
  /** 封面具体前景遮挡元素与位置 */
  foreground?: string
  /** 封面人物至少 2 处可见变化 */
  characterChange?: string
  /** 封面配角安排；无配角写“无额外配角” */
  companion?: string
  ctrReason: string
}

export interface PublishPlan {
  platforms: Partial<Record<PublishPlatformId, PlatformCopy>>
  cover: CoverPlan
  seriesTag?: SeriesTags
  activePlatform: PublishPlatformId
  generatedAt: string
  model: string
  warnings: string[]
}

export interface PublishPlanInput {
  copy: PanelCopyInput[]
  briefs: PanelBriefItem[]
  source: LinkSource | null
  character: string
  style: string
  seriesPlan?: RedrawSeriesPlan | null
  platform?: PublishPlatformId | null
  seriesTags?: Partial<SeriesTags>
  /** 用户输入并锁定的封面标题；存在时不允许模型改写 */
  lockedCoverTitle?: string
  signal?: AbortSignal
}

export interface PublishPlanResult {
  platforms: Partial<Record<PublishPlatformId, PlatformCopy>>
  cover?: CoverPlan
  seriesTags?: Partial<SeriesTags>
  warnings: string[]
  model: string
}

export interface OptimizeTagsInput {
  copy: PanelCopyInput[]
  briefs: PanelBriefItem[]
  source: LinkSource | null
  publish: PublishPlan
  platform?: PublishPlatformId | null
  signal?: AbortSignal
}

export interface OptimizeTagsPlatformResult {
  tags: string[]
  tagItems: TagItem[]
}

export interface OptimizeTagsResult {
  platforms: Partial<Record<PublishPlatformId, OptimizeTagsPlatformResult>>
  seriesTags?: Partial<SeriesTags>
  warnings: string[]
  model: string
}

function chars(text: string): string[] {
  return Array.from(text)
}

function truncate(text: string, max: number): string {
  const list = chars(text.trim())
  return list.length <= max ? list.join('') : list.slice(0, max).join('')
}

/** 正文超长时优先在句末/词边界截断，避免英文单词或中文句子被硬切。 */
function truncateBody(text: string, max: number, language: 'zh' | 'en'): string {
  const trimmed = text.trim()
  const list = chars(trimmed)
  if (list.length <= max) return trimmed
  const head = list.slice(0, max)
  if (language === 'en') {
    const slice = head.join('')
    const sentence = Math.max(
      slice.lastIndexOf('. '),
      slice.lastIndexOf('! '),
      slice.lastIndexOf('? '),
      slice.lastIndexOf('\n'),
    )
    if (sentence >= Math.floor(max * 0.55)) return slice.slice(0, sentence + 1).trimEnd()
    const space = slice.lastIndexOf(' ')
    if (space >= Math.floor(max * 0.55)) return `${slice.slice(0, space).trimEnd()}…`
    return `${list
      .slice(0, max - 1)
      .join('')
      .trimEnd()}…`
  }
  const slice = head.join('')
  const sentence = Math.max(
    slice.lastIndexOf('。'),
    slice.lastIndexOf('！'),
    slice.lastIndexOf('？'),
    slice.lastIndexOf('\n'),
  )
  if (sentence >= Math.floor(max * 0.55)) return slice.slice(0, sentence + 1).trimEnd()
  const clause = Math.max(slice.lastIndexOf('，'), slice.lastIndexOf('；'), slice.lastIndexOf('、'))
  if (clause >= Math.floor(max * 0.55)) return `${slice.slice(0, clause).trimEnd()}…`
  return `${list
    .slice(0, max - 1)
    .join('')
    .trimEnd()}…`
}

function stripTitleQuotes(text: string): string {
  return text
    .trim()
    .replace(/^["'“”‘’《》]+|["'“”‘’《》]+$/g, '')
    .trim()
}

const FALLBACK_EN_TITLES = [
  'The psychology truth behind your anxiety',
  'Why you feel tired before you even start',
  'Stop waiting to feel ready: start in 5 minutes',
  'Your emotions do not disappear, they move',
  'A 13-page vintage guide to overthinking',
]

const FALLBACK_EN_BODY =
  'A vintage illustrated series on anxiety, procrastination and unspoken emotions. Save this for the days you feel stuck and share it with someone who needs it.'

const FALLBACK_COVER: CoverPlan = {
  title: '心理学上有一个真相',
  expression: '与主题情绪一致的鲜明表情',
  action: '与主题相关的动作',
  gesture: '指向标题或握拳',
  props: [],
  composition: '角色居中偏下，作为唯一主视觉，2–3 个主题道具围绕角色互动，背景带环境纵深',
  scene: '围绕主题设计具体环境场景，背景有与文案相关的空间和器物层次',
  lighting: '明确主光源方向、冷暖对比和柔和投影，让角色与道具形成明暗层次',
  layers: '前景有主题道具或环境遮挡，中景角色与核心道具互动，背景有空间纵深',
  staging: '按角色可变项加入贴合主题的临时配饰或状态，保留固定标志物',
  emotionBeat: '与主题匹配的鲜明情绪与视线目标，不要默认张嘴大笑',
  foreground: '前景加入一个具体道具或环境遮挡形成框景，不遮挡主体和顶部叠字区',
  characterChange: '按角色可变项安排至少 2 处可见变化，保留固定标志物和禁改项',
  companion: '无额外配角',
  ctrReason: '反差标题 + 角色明确表情和手势，前景道具与场景营造强点击画面',
}

function fallbackZhTitleCandidates(
  copy: PanelCopyInput[],
  source: LinkSource | null,
  spec: PublishPlatformSpec,
): TitleCandidate[] {
  const sourceTitles = source ? [source.title] : []
  const lines = copy.flatMap((item) => [item.top, item.bottom]).filter(Boolean)
  const pool = [...lines, ...sourceTitles].filter(Boolean)
  const out: TitleCandidate[] = []
  const seen = new Set<string>()
  for (const line of pool) {
    const text = truncate(stripTitleQuotes(line), spec.titleMax)
    if (!text || seen.has(text)) continue
    seen.add(text)
    out.push({ text, type: '原文提炼', reason: '来自原文案，保证与内容一致', score: 82 })
    if (out.length >= 4) break
  }
  while (out.length < 3) {
    out.push({ text: truncate(FALLBACK_COVER.title, spec.titleMax), type: '主题', reason: '兜底标题', score: 76 })
  }
  return out
}

function fallbackPlatformCopy(
  spec: PublishPlatformSpec,
  copy: PanelCopyInput[],
  source: LinkSource | null,
  seriesTag?: string,
): PlatformCopy {
  const resolvedSeries = normalizeTag(seriesTag ?? deriveSeriesTags(copy, source)[spec.language], spec.language)
  const tagItems = fallbackTagItems({ spec, copy, source, seriesTag: resolvedSeries })
  const tags = tagItemsToTags(tagItems)
  if (spec.language === 'en') {
    const titles: TitleCandidate[] = FALLBACK_EN_TITLES.map((text, index) => ({
      text: truncate(text, spec.titleMax),
      type: index === 0 ? '反常识' : index === 2 ? '行动' : '共鸣',
      reason: '英文兜底标题',
      score: 80 - index,
    }))
    return {
      platform: spec.id,
      language: 'en',
      titles,
      primaryTitle: titles[0]?.text ?? FALLBACK_EN_TITLES[0] ?? '',
      body: truncateBody(FALLBACK_EN_BODY, spec.bodyMax, spec.language),
      tags,
      tagItems,
    }
  }

  const titles = fallbackZhTitleCandidates(copy, source, spec)
  const topLines = copy
    .flatMap((item) => [item.top, item.bottom])
    .filter(Boolean)
    .slice(0, 4)
  const ending =
    source === null
      ? '把这段话收藏起来，也转给需要的朋友。'
      : '这些焦虑和情绪的内耗，其实都有迹可循。收藏起来，焦虑的时候翻出来看看，也转给需要的朋友。'
  const body = truncateBody(`${topLines.join('。')}。${ending}`, spec.bodyMax, spec.language)
  return {
    platform: spec.id,
    language: 'zh',
    titles,
    primaryTitle: titles[0]?.text ?? truncate(FALLBACK_COVER.title, spec.titleMax),
    body,
    tags,
    tagItems,
  }
}

function readTitleCandidate(value: unknown, spec: PublishPlatformSpec): TitleCandidate | null {
  if (typeof value === 'string') {
    const text = truncate(stripTitleQuotes(value), spec.titleMax)
    return text ? { text, type: '通用', reason: '', score: 80 } : null
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const record = value as Record<string, unknown>
  const raw = typeof record.text === 'string' ? record.text : typeof record.title === 'string' ? record.title : ''
  const text = truncate(stripTitleQuotes(raw), spec.titleMax)
  if (!text) return null
  const type = typeof record.type === 'string' ? record.type.trim() : '通用'
  const reason = typeof record.reason === 'string' ? record.reason.trim() : ''
  const rawScore = typeof record.score === 'number' ? record.score : Number(record.score)
  const score = Number.isFinite(rawScore) ? Math.max(0, Math.min(100, Math.round(rawScore))) : 80
  return { text, type: type || '通用', reason, score }
}

export function normalizePlatformCopy(
  value: unknown,
  spec: PublishPlatformSpec,
  copy: PanelCopyInput[],
  source: LinkSource | null,
  seriesTag?: string,
): PlatformCopy {
  const resolvedSeries = normalizeTag(seriesTag ?? deriveSeriesTags(copy, source)[spec.language], spec.language)
  const fallback = fallbackPlatformCopy(spec, copy, source, resolvedSeries)
  if (!value || typeof value !== 'object' || Array.isArray(value)) return fallback
  const record = value as Record<string, unknown>
  const titles: TitleCandidate[] = []
  if (Array.isArray(record.titles)) {
    for (const item of record.titles) {
      const candidate = readTitleCandidate(item, spec)
      if (!candidate || titles.some((entry) => entry.text === candidate.text)) continue
      titles.push(candidate)
      if (titles.length >= 5) break
    }
  }
  for (const candidate of fallback.titles) {
    if (titles.length >= 3) break
    if (!titles.some((entry) => entry.text === candidate.text)) titles.push(candidate)
  }
  if (titles.length === 0) titles.push(...fallback.titles)
  const primaryRaw = typeof record.primaryTitle === 'string' ? record.primaryTitle : ''
  const primaryTitle = truncate(stripTitleQuotes(primaryRaw), spec.titleMax) || titles[0]?.text || fallback.primaryTitle
  const bodyRaw = typeof record.body === 'string' ? record.body.trim() : ''
  const body = truncateBody(bodyRaw || fallback.body, spec.bodyMax, spec.language)
  const rawTags = Array.isArray(record.tagItems) && record.tagItems.length > 0 ? record.tagItems : record.tags
  const tagItems = normalizeTagItems(rawTags, {
    spec,
    seriesTag: resolvedSeries,
    sourceTags: source?.tags ?? [],
    fillPool: fallback.tagItems ?? [],
  })
  const tags = tagItemsToTags(tagItems)
  return { platform: spec.id, language: spec.language, titles, primaryTitle, body, tags, tagItems }
}

export function normalizeCoverPlan(value: unknown, copy: PanelCopyInput[], lockedCoverTitle?: string): CoverPlan {
  const lockedTitle = lockedCoverTitle?.trim() ?? ''
  const fallback: CoverPlan = {
    ...FALLBACK_COVER,
    title: lockedTitle || stripTitleQuotes(copy[0]?.top || FALLBACK_COVER.title),
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return fallback
  const record = value as Record<string, unknown>
  const read = (key: string, max = 200) => (typeof record[key] === 'string' ? truncate(record[key] as string, max) : '')
  const props = Array.isArray(record.props)
    ? record.props
        .filter((item): item is string => typeof item === 'string')
        .map((item) => item.trim())
        .filter(Boolean)
        .slice(0, 6)
    : fallback.props
  const modelTitle = stripTitleQuotes(read('title', 80))
  return {
    title: lockedTitle || modelTitle || fallback.title,
    expression: read('expression', 60) || fallback.expression,
    action: read('action', 80) || fallback.action,
    gesture: read('gesture', 60) || fallback.gesture,
    props: props.length > 0 ? props : fallback.props,
    composition: read('composition', 160) || fallback.composition,
    scene: read('scene', 120) || fallback.scene,
    lighting: read('lighting', 100) || fallback.lighting,
    layers: read('layers', 120) || fallback.layers,
    staging: read('staging', 100) || fallback.staging,
    emotionBeat: read('emotionBeat', 100) || fallback.emotionBeat,
    foreground: read('foreground', 100) || fallback.foreground,
    characterChange: read('characterChange', 100) || fallback.characterChange,
    companion: read('companion', 120) || fallback.companion,
    ctrReason: read('ctrReason', 160) || fallback.ctrReason,
  }
}

export function fallbackPublishPlan(
  copy: PanelCopyInput[],
  source: LinkSource | null,
  seriesTags?: Partial<SeriesTags>,
  seriesPlan?: RedrawSeriesPlan | null,
  lockedCoverTitle?: string,
): { platforms: Partial<Record<PublishPlatformId, PlatformCopy>>; cover: CoverPlan; seriesTag: SeriesTags } {
  const derived = deriveSeriesTags(copy, source)
  const seriesTag: SeriesTags = {
    zh: normalizeTag(seriesTags?.zh || derived.zh, 'zh') || derived.zh,
    en: normalizeTag(seriesTags?.en || derived.en, 'en') || derived.en,
  }
  const platforms: Partial<Record<PublishPlatformId, PlatformCopy>> = {}
  for (const spec of PUBLISH_PLATFORMS) {
    platforms[spec.id] = fallbackPlatformCopy(spec, copy, source, seriesTag[spec.language])
  }
  return { platforms, cover: fallbackCoverPlan(copy, seriesPlan, lockedCoverTitle), seriesTag }
}

export function fallbackCoverPlan(
  copy: PanelCopyInput[],
  seriesPlan?: RedrawSeriesPlan | null,
  lockedCoverTitle?: string,
): CoverPlan {
  const plan = normalizeCoverPlan(null, copy, lockedCoverTitle)
  const card = seriesPlan?.cards[0]
  if (!card) return plan
  return {
    ...plan,
    scene: card.scene || plan.scene,
    lighting: card.lighting || plan.lighting,
    staging: card.stagingHint || plan.staging,
    emotionBeat: card.emotionBeat || card.beatTop || plan.emotionBeat,
    foreground: card.foreground || plan.foreground,
    characterChange: card.characterChange || plan.characterChange,
    companion: card.companion || plan.companion,
  }
}

function contentLines(copy: PanelCopyInput[], briefs: PanelBriefItem[]): string {
  return copy
    .map((item) => {
      const brief = briefs.find((entry) => entry.index === item.index)
      const topBrief = brief?.top.description ? `（${brief.top.description}）` : ''
      const bottomBrief = brief?.bottom.description ? `（${brief.bottom.description}）` : ''
      return `#${item.index + 1}\n上格：${item.top}${topBrief}\n下格：${item.bottom}${bottomBrief}`
    })
    .join('\n\n')
}

function platformRules(specs: PublishPlatformSpec[]): string {
  return specs
    .map(
      (spec) =>
        `- ${spec.id}（${spec.label}，${spec.language === 'en' ? '英文' : '中文'}）：${spec.hint} 标题上限 ${spec.titleMax} 字/字符，正文 ${spec.bodyMin}–${spec.bodyMax} 字/字符，标签恰好 3 个（${describeTagTierRules(spec.id)}，系列标签固定末位）。`,
    )
    .join('\n')
}

function resolveBatchSeriesTags(
  root: Record<string, unknown>,
  specs: PublishPlatformSpec[],
  input: { copy: PanelCopyInput[]; source: LinkSource | null; seriesTags?: Partial<SeriesTags> },
): Partial<SeriesTags> {
  const rawSeries =
    root.seriesTags && typeof root.seriesTags === 'object' && !Array.isArray(root.seriesTags)
      ? (root.seriesTags as Record<string, unknown>)
      : root.seriesTag && typeof root.seriesTag === 'object' && !Array.isArray(root.seriesTag)
        ? (root.seriesTag as Record<string, unknown>)
        : {}
  const derived = deriveSeriesTags(input.copy, input.source)
  const out: Partial<SeriesTags> = {}
  for (const language of new Set(specs.map((spec) => spec.language))) {
    const current = input.seriesTags?.[language]
    const currentNormalized = current ? normalizeTag(current, language) : ''
    const responseValue = typeof rawSeries[language] === 'string' ? (rawSeries[language] as string) : ''
    const responseNormalized = normalizeTag(responseValue, language)
    out[language] = currentNormalized || responseNormalized || derived[language]
  }
  return out
}

function parseBatch(
  raw: string,
  specs: PublishPlatformSpec[],
  input: {
    copy: PanelCopyInput[]
    source: LinkSource | null
    includeCover: boolean
    seriesTags?: Partial<SeriesTags>
    lockedCoverTitle?: string
  },
): {
  platforms: Partial<Record<PublishPlatformId, PlatformCopy>>
  cover?: CoverPlan
  seriesTags: Partial<SeriesTags>
} {
  const data = extractJson(raw, '发布文案')
  const root = data && typeof data === 'object' && !Array.isArray(data) ? (data as Record<string, unknown>) : {}
  const rawPlatforms =
    root.platforms && typeof root.platforms === 'object' && !Array.isArray(root.platforms)
      ? (root.platforms as Record<string, unknown>)
      : root
  const seriesTags = resolveBatchSeriesTags(root, specs, input)
  const platforms: Partial<Record<PublishPlatformId, PlatformCopy>> = {}
  for (const spec of specs) {
    platforms[spec.id] = normalizePlatformCopy(
      rawPlatforms[spec.id],
      spec,
      input.copy,
      input.source,
      seriesTags[spec.language],
    )
  }
  const cover = input.includeCover ? normalizeCoverPlan(root.cover, input.copy, input.lockedCoverTitle) : undefined
  return { platforms, cover, seriesTags }
}

async function requestBatch(
  specs: PublishPlatformSpec[],
  input: PublishPlanInput,
  includeCover: boolean,
): Promise<{
  platforms: Partial<Record<PublishPlatformId, PlatformCopy>>
  cover?: CoverPlan
  seriesTags: Partial<SeriesTags>
}> {
  const isEnglish = specs.every((spec) => spec.language === 'en')
  const lockedCoverTitle = input.lockedCoverTitle?.trim() ?? ''
  const languages = new Set(specs.map((spec) => spec.language))
  const languageInstruction = isEnglish
    ? 'Write all titles, body text and hashtags in natural English. Hashtags must be lowercase English, start with # and contain no spaces.'
    : 'Write all titles, body text and hashtags in natural Chinese. 标题与正文不要出现“震惊、必看、绝了”这类标题党词；标题前 6 个字要有钩子；标签必须带 #，标签之间不要重复。'
  const copyText = contentLines(input.copy, input.briefs)
  const derivedSeries = deriveSeriesTags(input.copy, input.source)
  const currentSeries = input.seriesTags ?? {}
  const seriesLines: string[] = []
  if (languages.has('zh')) {
    const currentZh = currentSeries.zh ? normalizeTag(currentSeries.zh, 'zh') : ''
    seriesLines.push(
      `- 中文系列标签（所有中文平台共用）：${currentZh || `${derivedSeries.zh}（可沿用，也可根据来源标题/内容提炼一个更贴切的 2–12 字系列标签）`}`,
    )
  }
  if (languages.has('en')) {
    const currentEn = currentSeries.en ? normalizeTag(currentSeries.en, 'en') : ''
    seriesLines.push(
      `- English series hashtag (shared by all English platforms): ${currentEn || `${derivedSeries.en} (reuse it or propose a better short lowercase English hashtag)`}`,
    )
  }
  const seriesSchema = [languages.has('zh') ? '"zh":"#..."' : '', languages.has('en') ? '"en":"#..."' : '']
    .filter(Boolean)
    .join(',')
  const coverTitleRule = lockedCoverTitle
    ? `- title：必须原样返回已锁定的封面标题「${lockedCoverTitle}」，不要改写、不要加引号。`
    : `- title：封面大标题，中文，最多 ${REDRAW_COVER.title.maxLines} 行（约 ${Math.floor(REDRAW_COVER.title.maxWidth / REDRAW_COVER.title.fontSize) * REDRAW_COVER.title.maxLines} 个中文字符），口语化、有冲突或缺口感。`
  const coverInstruction = includeCover
    ? `\n同时给出 1 个封面方案，用于额外生成一张封面图（大标题 + 角色主视觉）：
${coverTitleRule}
- expression：角色表情（如惊讶、委屈、笃定、松一口气）。
- action：角色动作（与主题强相关）。
- gesture：角色手势（指向标题、握拳、摊手、托腮、比数字等）。
- props：2–3 个从主题提炼的象征性道具，避免通用古董填料。
- composition：构图与视觉焦点，要求中等偏高密度、主体明确但不堆满。
- scene：具体场景与环境空间关系。
- lighting：主光源方向、冷暖、投影与氛围。
- layers：前景 / 主体 / 背景层次安排。
- staging：角色临时配饰、状态或小配角，保留固定标志物。
- emotionBeat：封面的情绪节拍与视线目标，不能默认大笑。
- foreground：具体前景遮挡元素与位置，不遮挡主体和顶部叠字区。
- characterChange：封面人物至少 2 处可见变化，不能改禁改项。
- companion：封面配角身份/职责/互动，或“无额外配角”。
- ctrReason：这条封面为什么能提高点击率。`
    : ''
  const coverSchema = includeCover
    ? '"cover":{"title":"...","expression":"...","action":"...","gesture":"...","props":["..."],"composition":"...","scene":"...","lighting":"...","layers":"...","staging":"...","emotionBeat":"...","foreground":"...","characterChange":"...","companion":"...","ctrReason":"..."},'
    : ''
  const platformSchema = specs
    .map(
      (spec) =>
        `"${spec.id}":{"titles":[{"text":"...","type":"...","reason":"...","score":85}],"primaryTitle":"...","body":"...","tags":[{"tag":"#...","tier":"core|method|series","reason":"中文短理由","fromSource":false}]}`,
    )
    .join(',')
  const prompt = `你是资深自媒体编辑，擅长在不虚构事实的前提下写出有点击率的标题、正文和话题标签。下面是一套上下双格图文内容，请按每个平台的规则分别输出。

内容信息：
- 来源标题：${input.source?.title || '（无）'}
- 来源正文：${input.source?.caption?.slice(0, 1200) || '（无）'}
- 原笔记标签：${input.source?.tags?.length ? input.source.tags.slice(0, 30).join('、') : '（无）'}
- 角色设定：${input.character.slice(0, 600) || '参考角色参考图'}
- 画风：${input.style.slice(0, 400) || '复古博物图鉴'}
- 系列视觉规划：${input.seriesPlan ? seriesPlanSummary(input.seriesPlan).slice(0, 600) : '（无）'}
${copyText}

系列标签：
${seriesLines.join('\n')}

平台规则：
${platformRules(specs)}
${coverInstruction}

通用要求：
- 每个平台给 3–5 个标题候选，每个候选含 text（标题）、type（反常识 / 痛点 / 结果 / 悬念 / 数字 / 共鸣 等）、reason（为什么吸引点击）、score（0–100 预估点击分）。
- primaryTitle 从候选里选 1 个最适合的作为主标题。
- body 写正文，不要堆砌标签；开头 1–2 句钩子，中间 2–3 个要点，结尾一句互动或收藏引导；不要虚构研究、数据或专家。
- tags 写话题标签对象数组，每个平台必须恰好 3 个：1 个 core（主题/搜索大词）、1 个 method（方法/行动/结果词）、1 个 series（系列标签），不再输出 niche；全部以 # 开头、不要重复；系列标签 tag 与 seriesTags 对应语言一致并排最后。
- 原笔记标签只保留与当前内容相关、适合该平台的，保留时写 "fromSource": true；过泛词（日常/分享/生活/干货等）不要保留。
- reason 用中文写 8–24 字，说明选这个标签的理由及对应的内容点。
- 避免诊断/治疗承诺词（如抑郁症、治愈率、包治）和与内容无关的热词。
- ${languageInstruction}
- 标题和正文必须与上面的内容一致，不要编造内容里没有的事实。

只输出 JSON，不要 Markdown 代码块、不要解释：
{"seriesTags":{${seriesSchema}},${coverSchema}"platforms":{${platformSchema}}}`

  const { chatJson } = await import('../openai/json.ts')
  const result = await chatJson(
    { baseUrl: ENDPOINTS.text.baseUrl, apiKey: ENDPOINTS.text.apiKey },
    {
      model: ENDPOINTS.text.model,
      messages: [
        { role: 'system', content: '你只输出合法 JSON。不要改写原文，不要编造事实。' },
        { role: 'user', content: prompt },
      ],
      temperature: 0.6,
      stream: true,
      extra: { thinking: { type: 'disabled' } },
    },
    {
      baseMaxTokens: 6000,
      maxMaxTokens: 12000,
      retryPrompt: `上次输出无法解析。请只输出 JSON：{"seriesTags":{${seriesSchema}},${coverSchema}"platforms":{...}}，标签用对象数组，不要代码块，字符串用双引号。`,
      signal: input.signal,
      logLabel: isEnglish ? '发布文案·海外' : '发布文案·国内',
      connectTimeoutMs: 60_000,
      idleTimeoutMs: 180_000,
      parse: (raw) =>
        parseBatch(raw, specs, {
          copy: input.copy,
          source: input.source,
          includeCover,
          seriesTags: input.seriesTags,
          lockedCoverTitle: input.lockedCoverTitle,
        }),
    },
  )
  return result.data
}

/** 一次生成 9 个平台的发布文案 + 封面方案；可只重写单个平台。 */
export async function buildPublishPlan(input: PublishPlanInput): Promise<PublishPlanResult> {
  const warnings: string[] = []
  const lockedCoverTitle = input.lockedCoverTitle?.trim() ?? ''
  const fallback = fallbackPublishPlan(
    input.copy,
    input.source,
    input.seriesTags,
    input.seriesPlan,
    lockedCoverTitle || undefined,
  )
  const model = ENDPOINTS.text.model || '未配置'

  if (!isEndpointConfigured(ENDPOINTS.text)) {
    warnings.push('未配置文本模型：发布文案使用本地兜底模板')
    return {
      ...fallback,
      platforms: fallback.platforms,
      cover: fallback.cover,
      seriesTags: fallback.seriesTag,
      warnings,
      model,
    }
  }

  const specs = input.platform ? [platformSpec(input.platform)] : PUBLISH_PLATFORMS
  const domestic = specs.filter((spec) => spec.language === 'zh')
  const overseas = specs.filter((spec) => spec.language === 'en')
  const platforms: Partial<Record<PublishPlatformId, PlatformCopy>> = {}
  const seriesTags: Partial<SeriesTags> = {}
  let cover: CoverPlan | undefined

  if (domestic.length > 0) {
    try {
      const result = await requestBatch(domestic, { ...input, platform: null }, !input.platform)
      Object.assign(platforms, result.platforms)
      Object.assign(seriesTags, result.seriesTags)
      cover = result.cover
    } catch (error) {
      if (input.signal?.aborted) throw error
      warnings.push(`国内平台文案生成失败，已用兜底模板：${messageOf(error)}`)
      for (const spec of domestic) platforms[spec.id] = fallback.platforms[spec.id]
      seriesTags.zh = fallback.seriesTag.zh
      cover = fallback.cover
    }
  }

  if (overseas.length > 0) {
    try {
      const result = await requestBatch(overseas, { ...input, platform: null }, false)
      Object.assign(platforms, result.platforms)
      Object.assign(seriesTags, result.seriesTags)
    } catch (error) {
      if (input.signal?.aborted) throw error
      warnings.push(`海外平台文案生成失败，已用兜底模板：${messageOf(error)}`)
      for (const spec of overseas) platforms[spec.id] = fallback.platforms[spec.id]
      seriesTags.en = fallback.seriesTag.en
    }
  }

  if (cover && lockedCoverTitle) cover = { ...cover, title: lockedCoverTitle }

  return {
    platforms,
    cover,
    seriesTags,
    warnings,
    model,
  }
}

function tagPromptSpec(spec: PublishPlatformSpec, publish: PublishPlan): TagOptimizePlatform {
  const copy = publish.platforms[spec.id]
  return {
    ...spec,
    currentTitle: copy?.primaryTitle,
    currentBody: copy?.body,
    currentTags: copy?.tags,
  }
}

async function requestTagBatch(
  specs: PublishPlatformSpec[],
  input: OptimizeTagsInput,
): Promise<{ platforms: Record<string, OptimizeTagsPlatformResult>; seriesTags: Partial<SeriesTags> }> {
  const isEnglish = specs.every((spec) => spec.language === 'en')
  const prompt = buildTagOptimizationPrompt({
    specs: specs.map((spec) => tagPromptSpec(spec, input.publish)),
    copy: input.copy,
    briefs: input.briefs,
    source: input.source,
    seriesTags: input.publish.seriesTag,
  })
  const languages = new Set(specs.map((spec) => spec.language))
  const seriesSchema = [languages.has('zh') ? '"zh":"#..."' : '', languages.has('en') ? '"en":"#..."' : '']
    .filter(Boolean)
    .join(',')
  const { chatJson } = await import('../openai/json.ts')
  const result = await chatJson(
    { baseUrl: ENDPOINTS.text.baseUrl, apiKey: ENDPOINTS.text.apiKey },
    {
      model: ENDPOINTS.text.model,
      messages: [
        { role: 'system', content: '你只输出合法 JSON。只优化话题标签，不改写标题和正文，不编造事实。' },
        { role: 'user', content: prompt },
      ],
      temperature: 0.5,
      stream: true,
      extra: { thinking: { type: 'disabled' } },
    },
    {
      baseMaxTokens: 4000,
      maxMaxTokens: 8000,
      retryPrompt: `上次输出无法解析。请只输出 JSON：{"seriesTags":{${seriesSchema}},"platforms":{"<id>":{"tags":[{"tag":"#...","tier":"core|method|series","reason":"...","fromSource":false}]}}}，不要代码块，字符串用双引号。`,
      signal: input.signal,
      logLabel: isEnglish ? '话题标签优化·海外' : '话题标签优化·国内',
      connectTimeoutMs: 60_000,
      idleTimeoutMs: 180_000,
      parse: (raw) =>
        parseTagResponse(raw, specs, {
          copy: input.copy,
          briefs: input.briefs,
          source: input.source,
          currentSeries: input.publish.seriesTag,
        }),
    },
  )
  return result.data
}

/** 只优化话题标签，不改标题与正文；可指定单个平台或全部 9 平台。 */
export async function optimizePlatformTags(input: OptimizeTagsInput): Promise<OptimizeTagsResult> {
  const warnings: string[] = []
  const model = ENDPOINTS.text.model || '未配置'
  const specs = input.platform ? [platformSpec(input.platform)] : PUBLISH_PLATFORMS
  const derived = deriveSeriesTags(input.copy, input.source)
  const currentSeries = input.publish.seriesTag
  const fallbackSeries: Partial<SeriesTags> = {}
  for (const language of new Set(specs.map((spec) => spec.language))) {
    fallbackSeries[language] =
      normalizeTag(currentSeries?.[language] || derived[language], language) || derived[language]
  }
  const fallbackFor = (
    batch: PublishPlatformSpec[],
  ): Partial<Record<PublishPlatformId, OptimizeTagsPlatformResult>> => {
    const out: Partial<Record<PublishPlatformId, OptimizeTagsPlatformResult>> = {}
    for (const spec of batch) {
      const seriesTag = fallbackSeries[spec.language] || derived[spec.language]
      const tagItems = fallbackTagItems({
        spec,
        copy: input.copy,
        briefs: input.briefs,
        source: input.source,
        seriesTag,
      })
      out[spec.id] = { tags: tagItemsToTags(tagItems), tagItems }
    }
    return out
  }

  if (!isEndpointConfigured(ENDPOINTS.text)) {
    warnings.push('未配置文本模型：话题标签使用本地规则生成')
    return { platforms: fallbackFor(specs), seriesTags: fallbackSeries, warnings, model }
  }

  const domestic = specs.filter((spec) => spec.language === 'zh')
  const overseas = specs.filter((spec) => spec.language === 'en')
  const platforms: Partial<Record<PublishPlatformId, OptimizeTagsPlatformResult>> = {}
  const seriesTags: Partial<SeriesTags> = {}

  if (domestic.length > 0) {
    try {
      const result = await requestTagBatch(domestic, input)
      for (const spec of domestic) {
        const copy = result.platforms[spec.id]
        if (copy) platforms[spec.id] = { tags: copy.tags, tagItems: copy.tagItems }
      }
      if (result.seriesTags.zh) seriesTags.zh = result.seriesTags.zh
    } catch (error) {
      if (input.signal?.aborted) throw error
      warnings.push(`国内平台标签优化失败，已用本地规则：${messageOf(error)}`)
      Object.assign(platforms, fallbackFor(domestic))
      seriesTags.zh = fallbackSeries.zh
    }
  }

  if (overseas.length > 0) {
    try {
      const result = await requestTagBatch(overseas, input)
      for (const spec of overseas) {
        const copy = result.platforms[spec.id]
        if (copy) platforms[spec.id] = { tags: copy.tags, tagItems: copy.tagItems }
      }
      if (result.seriesTags.en) seriesTags.en = result.seriesTags.en
    } catch (error) {
      if (input.signal?.aborted) throw error
      warnings.push(`海外平台标签优化失败，已用本地规则：${messageOf(error)}`)
      Object.assign(platforms, fallbackFor(overseas))
      seriesTags.en = fallbackSeries.en
    }
  }

  return { platforms, seriesTags, warnings, model }
}

export function platformPublishText(copy: PlatformCopy): string {
  return `${copy.primaryTitle}\n\n${copy.body}\n\n${copy.tags.join(' ')}`.trim()
}

export function buildPlatformsMarkdown(plan: PublishPlan): string {
  const lines: string[] = ['# 自媒体发布文案', '']
  lines.push('## 封面方案', '')
  lines.push(`- 封面标题：${plan.cover.title}`)
  lines.push(`- 角色表情：${plan.cover.expression}`)
  lines.push(`- 角色动作：${plan.cover.action}`)
  lines.push(`- 角色手势：${plan.cover.gesture}`)
  lines.push(`- 道具：${plan.cover.props.join('、') || '—'}`)
  lines.push(`- 构图：${plan.cover.composition}`)
  lines.push(`- 场景：${plan.cover.scene || '—'}`)
  lines.push(`- 光影：${plan.cover.lighting || '—'}`)
  lines.push(`- 层次：${plan.cover.layers || '—'}`)
  lines.push(`- 造型与配角：${plan.cover.staging || '—'}`)
  lines.push(`- 点击率理由：${plan.cover.ctrReason}`)
  lines.push('')
  if (plan.seriesTag) {
    lines.push('## 系列标签', '')
    lines.push(`- 中文平台：${plan.seriesTag.zh}`)
    lines.push(`- English：${plan.seriesTag.en}`)
    lines.push('')
  }

  for (const spec of PUBLISH_PLATFORMS) {
    const copy = plan.platforms[spec.id]
    if (!copy) continue
    lines.push(`## ${spec.label}（${spec.id} · ${spec.language === 'en' ? '英文' : '中文'}）`, '')
    lines.push('### 主标题', '', copy.primaryTitle, '')
    lines.push('### 标题候选', '', '| 标题 | 类型 | 理由 | 预估分 |', '| --- | --- | --- | --- |')
    for (const title of copy.titles) {
      lines.push(
        `| ${title.text.replace(/\|/g, '\\|')} | ${title.type.replace(/\|/g, '\\|')} | ${title.reason.replace(/\|/g, '\\|')} | ${title.score} |`,
      )
    }
    lines.push('', '### 正文', '', copy.body, '')
    lines.push('### 话题标签', '', copy.tags.join(' '), '')
    if (copy.tagItems?.length) {
      lines.push('#### 标签分层与理由', '')
      for (const tier of TAG_TIER_ORDER) {
        const group = copy.tagItems.filter((item) => item.tier === tier)
        if (group.length === 0) continue
        lines.push(`- **${TAG_TIER_LABELS[tier]}**：`)
        for (const item of group) {
          const sourceNote = item.fromSource ? '（原笔记标签）' : ''
          lines.push(`  - ${item.tag}：${item.reason || '—'}${sourceNote}`)
        }
      }
      lines.push('')
    }
    if (!copy.tagItems?.length) lines.push('')
  }
  lines.push(`> 生成模型：${plan.model}；生成时间：${plan.generatedAt}`, '')
  return lines.join('\n')
}

export function buildCoverPlanJson(cover: CoverPlan): string {
  return JSON.stringify(cover, null, 2)
}

export function buildPlatformsJson(plan: PublishPlan): string {
  return JSON.stringify(
    {
      format: 'workbench-redraw-publish',
      version: 2,
      generatedAt: plan.generatedAt,
      model: plan.model,
      activePlatform: plan.activePlatform,
      cover: plan.cover,
      seriesTags: plan.seriesTag ?? null,
      platforms: plan.platforms,
      warnings: plan.warnings,
    },
    null,
    2,
  )
}

/** 每个平台一套可复制的标题 / 正文 / 标签文件。 */
export function buildPlatformEntries(plan: PublishPlan): Array<{ path: string; data: string }> {
  const entries: Array<{ path: string; data: string }> = []
  for (const spec of PUBLISH_PLATFORMS) {
    const copy = plan.platforms[spec.id]
    if (!copy) continue
    const dir = `publish/${spec.id}`
    entries.push({ path: `${dir}/title.txt`, data: `${copy.primaryTitle}\n` })
    entries.push({ path: `${dir}/body.md`, data: `${copy.body}\n` })
    entries.push({ path: `${dir}/tags.txt`, data: `${copy.tags.join(' ')}\n` })
  }
  return entries
}
