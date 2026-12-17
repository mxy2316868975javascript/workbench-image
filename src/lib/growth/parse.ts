/** 内容增长的模型输出解析器与配图提示词；纯函数，不依赖 openai 运行时，便于 Node 单测。 */
import { AppError } from '../errors.ts'
import { extractJson } from '../openai/extract-json.ts'
import type { GrowthImageText } from './image-lines.ts'
import {
  GROWTH_MONETIZATION_KINDS,
  type GrowthAccountPlan,
  type GrowthLanguage,
  type GrowthMaintenancePlan,
  type GrowthMonetizationKind,
  type GrowthMonetizationOption,
  type GrowthMonetizationPlan,
  type GrowthNicheBrief,
  type GrowthReferenceAnalysis,
} from './types.ts'

export interface GrowthPostDraft {
  referenceId: string | null
  hook: string
  caption: string
  tags: string[]
  cta: string
  imageTitle: string
  imageSubtitle: string
  imagePoints: string[]
  imagePrompt: string
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function readString(value: unknown, maxLength: number): string {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : ''
}

function readStringArray(value: unknown, maxItems: number, maxLength: number): string[] {
  return Array.isArray(value)
    ? value
        .map((item) => readString(item, maxLength))
        .filter(Boolean)
        .slice(0, maxItems)
    : []
}

function readTags(value: unknown): string[] {
  const tags = readStringArray(value, 12, 60)
    .map((tag) => tag.replace(/^#+/, '').replace(/\s+/g, '').trim())
    .filter(Boolean)
  return [...new Set(tags)].slice(0, 10)
}

function requireText(value: string, label: string): string {
  if (!value) throw new AppError({ kind: 'validation', message: `模型输出缺少${label}` })
  return value
}

// ---------- 解析器 ----------

export function parseNicheBrief(raw: string): GrowthNicheBrief {
  const value = extractJson(raw)
  const record = isRecord(value) ? value : {}
  const brief: GrowthNicheBrief = {
    niche: requireText(readString(record.niche, 120), '细分领域'),
    audience: requireText(readString(record.audience, 400), '目标受众'),
    pillars: readStringArray(record.pillars, 5, 120),
    keywords: readStringArray(record.keywords, 8, 80),
    positioning: requireText(readString(record.positioning, 500), '一句话定位'),
  }
  if (brief.pillars.length === 0) throw new AppError({ kind: 'validation', message: '模型输出缺少内容支柱' })
  if (brief.keywords.length === 0) throw new AppError({ kind: 'validation', message: '模型输出缺少关键词' })
  return brief
}

export function parseAccountPlan(raw: string): GrowthAccountPlan {
  const value = extractJson(raw)
  const record = isRecord(value) ? value : {}
  const username = readString(record.username, 60)
    .replace(/^@+/, '')
    .replace(/[^a-zA-Z0-9._]/g, '')
  return {
    displayName: requireText(readString(record.displayName, 120), '显示名'),
    username: requireText(username, '用户名'),
    bio: requireText(readString(record.bio, 400), '简介'),
    logoPrompt: requireText(readString(record.logoPrompt, 800), 'Logo 提示词'),
  }
}

export function parseReferenceAnalysis(raw: string): GrowthReferenceAnalysis {
  const value = extractJson(raw)
  const record = isRecord(value) ? value : {}
  const analysis: GrowthReferenceAnalysis = {
    hook: requireText(readString(record.hook, 300), '钩子'),
    painPoint: requireText(readString(record.painPoint, 400), '痛点'),
    structure: readStringArray(record.structure, 10, 200),
    cta: requireText(readString(record.cta, 300), 'CTA'),
    whyViral: readStringArray(record.whyViral, 10, 300),
  }
  if (analysis.structure.length === 0) throw new AppError({ kind: 'validation', message: '模型输出缺少内容结构' })
  if (analysis.whyViral.length === 0) throw new AppError({ kind: 'validation', message: '模型输出缺少爆款原因' })
  return analysis
}

export function parseResearchSummary(raw: string): string[] {
  const value = extractJson(raw)
  const list = Array.isArray(value) ? value : isRecord(value) ? value.summary : null
  const summary = readStringArray(list, 10, 400)
  if (summary.length === 0) throw new AppError({ kind: 'validation', message: '模型输出缺少共性总结' })
  return summary
}

export function parsePosts(raw: string, validReferenceIds: Iterable<string> = []): GrowthPostDraft[] {
  const allowed = new Set(validReferenceIds)
  const value = extractJson(raw)
  const record = isRecord(value) ? value : {}
  const list = Array.isArray(record.posts) ? record.posts : []
  const posts: GrowthPostDraft[] = []
  for (const item of list.slice(0, 40)) {
    if (!isRecord(item)) continue
    const hook = requireText(readString(item.hook, 400), '帖子钩子')
    const caption = requireText(readString(item.caption, 4_000), '帖子正文')
    const cta = requireText(readString(item.cta, 300), '帖子 CTA')
    const imageTitle = requireText(readString(item.imageTitle, 120), '图上主标题')
    const imageSubtitle = requireText(readString(item.imageSubtitle, 240), '图上副标题')
    const imagePoints = readStringArray(item.imagePoints, 5, 200)
    if (imagePoints.length < 3) {
      throw new AppError({ kind: 'validation', message: '模型输出缺少图上要点（至少 3 条）' })
    }
    const imagePrompt = requireText(readString(item.imagePrompt, 2_000), '画面提示词')
    const tags = readTags(item.tags)
    if (tags.length === 0) throw new AppError({ kind: 'validation', message: '模型输出缺少帖子标签' })
    const referenceId = typeof item.referenceId === 'string' && allowed.has(item.referenceId) ? item.referenceId : null
    posts.push({
      referenceId,
      hook,
      caption,
      tags,
      cta,
      imageTitle,
      imageSubtitle,
      imagePoints,
      imagePrompt,
    })
  }
  if (posts.length === 0) throw new AppError({ kind: 'validation', message: '模型没有返回可用的帖子' })
  return posts
}

export function parseMaintenancePlan(raw: string): GrowthMaintenancePlan {
  const value = extractJson(raw)
  const record = isRecord(value) ? value : {}
  const replies: GrowthMaintenancePlan['replies'] = []
  if (Array.isArray(record.replies)) {
    for (const item of record.replies.slice(0, 10)) {
      if (!isRecord(item)) continue
      const scenario = readString(item.scenario, 200)
      const reply = readString(item.reply, 600)
      if (scenario && reply) replies.push({ scenario, reply })
    }
  }
  const checklist = readStringArray(record.checklist, 12, 240)
  if (replies.length === 0) throw new AppError({ kind: 'validation', message: '模型输出缺少回复模板' })
  if (checklist.length === 0) throw new AppError({ kind: 'validation', message: '模型输出缺少维护清单' })
  return { replies, checklist }
}

export function parseMonetizationPlan(raw: string): GrowthMonetizationPlan {
  const value = extractJson(raw)
  const record = isRecord(value) ? value : {}
  const list = Array.isArray(record.options) ? record.options : []
  const options: GrowthMonetizationOption[] = []
  const seen = new Set<GrowthMonetizationKind>()
  for (const item of list.slice(0, 6)) {
    if (!isRecord(item)) continue
    const kind = item.kind
    if (typeof kind !== 'string' || !GROWTH_MONETIZATION_KINDS.includes(kind as GrowthMonetizationKind)) continue
    if (seen.has(kind as GrowthMonetizationKind)) continue
    seen.add(kind as GrowthMonetizationKind)
    const title = readString(item.title, 160)
    const firstStep = readString(item.firstStep, 400)
    if (!title || !firstStep) continue
    options.push({
      kind: kind as GrowthMonetizationKind,
      title,
      firstStep,
      notes: readString(item.notes, 600),
    })
  }
  const missing = GROWTH_MONETIZATION_KINDS.filter((kind) => !seen.has(kind))
  if (missing.length > 0) {
    throw new AppError({ kind: 'validation', message: '模型输出缺少完整的三种变现方案' })
  }
  return { options, selectedKind: null }
}

// ---------- 配图提示词 ----------

export interface GrowthImageBrief extends GrowthImageText {
  /** 画面/插画方向 */
  visualPrompt: string
  language: GrowthLanguage
}

/** 结构化知识卡提示词：图上文字逐行写死，版式、字体层级和画面质量都明确约束。 */
export function buildGrowthImagePrompt(brief: GrowthImageBrief): string {
  const title = brief.title.trim()
  const subtitle = brief.subtitle.trim()
  const points = brief.points
    .map((point) => point.trim())
    .filter(Boolean)
    .slice(0, 5)
  const visualPrompt = brief.visualPrompt.trim()
  if (!title) throw new AppError({ kind: 'validation', message: '图上主标题为空' })
  if (!visualPrompt) throw new AppError({ kind: 'validation', message: '画面提示词为空' })
  if (points.length === 0) throw new AppError({ kind: 'validation', message: '图上要点为空' })

  const lines = [title, subtitle, ...points].filter(Boolean)
  const isEn = brief.language === 'en'
  const lead = isEn
    ? 'Premium square knowledge-card social media graphic (1:1), 1024x1024, high-detail editorial infographic illustration.'
    : '高端方形知识卡社交媒体配图（1:1），1024x1024，高细节编辑级信息图插画。'
  const languageRule = isEn
    ? 'All text drawn on the image uses English and must match the supplied lines exactly.'
    : '图上所有文字使用简体中文，并与给定文字逐字一致。'
  return [
    lead,
    `主题：${title}`,
    `画面与美术指导：${visualPrompt}`,
    '画面质量：高精度、细节丰富、层次清晰、主体突出、光影与材质细腻、配色统一且高级；构图完整，边缘干净，避免模糊、畸变、廉价模板感和塑料感。',
    '版式布局：顶部安全边距内放主标题（最大字号、加粗、强对比）；主标题下方放副标题（次级字号）；中部主体区纵向排列 3-5 条知识要点，每条独占一行、左对齐、行距均匀，可用极简圆点或小图标装饰；底部或侧边放置与主题呼应的精细插画/场景；四周保留安全边距，文字区与插画区互不遮挡。',
    languageRule,
    `画面上必须出现的文字共 ${lines.length} 行，必须逐字逐行绘制，不得增删、替换、改写、缩写或合并：`,
    lines.map((line) => `「${line}」`).join('\n'),
    '文字规则：每一行必须与给定内容逐字一致；字体清晰端正、字号足够大、对比度高、层级分明；长行自动缩小字号但不换行、不截断；不要给要点添加数字序号、字母或额外标签，不要合并相邻行，不要重复绘制文字。',
    '负面约束：不要出现未列出的任何文字、乱码、水印、logo、二维码、账号名、话题标签、图示标注、漂浮数字；不要在插画里写字。',
  ].join('\n')
}

/** Logo 生成保持原来的简单约束，不套知识卡版式。 */
export function buildGrowthLogoPrompt(prompt: string, language: GrowthLanguage): string {
  const trimmed = prompt.trim()
  if (!trimmed) throw new AppError({ kind: 'validation', message: 'Logo 提示词为空' })
  const guard =
    language === 'en'
      ? 'Clean brand avatar/logo mark, centered, simple, high quality, no watermark, no logo text, no extra gibberish text.'
      : '干净的品牌头像/logo 标记，居中简洁，高质量，不要水印，不要多余乱码文字。'
  return `${trimmed}\n${guard}`
}
