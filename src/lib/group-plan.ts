/**
 * 组图文案两阶段生成：
 * 1. 先按纯风格 + 原文文案风格生成完整文章和分段；
 * 2. 再按最终文章 + 原创 IP + 纯风格生成每段中文 imageHint 和英文 imagePrompt。
 * 两步都只发文本 chat/completions，不提交生图任务。
 */
import { extractJson } from './llm'
import { contentToText, requestChatJson } from './chat-client'
import { uid } from './image-utils'
import type { OperationTrace } from './operation-log'
import type { IpTemplateId } from './ip-template'
import { buildTemplateIdentityBlock, buildTemplateStyleBlock, getIpTemplate, isIpTemplateId } from './ip-template'
import type { IllustrationSettings, ReverseArticleSection } from './types'

/** IP 工坊投影和旧版 IP 都满足的最小文案字段。 */
export interface GroupPlanIp {
  name: string
  brief: string
  appearance: string
  outfit: string
  colors: string
  personality: string
  /** 内置模板 id：由模板提供身份与画风锁 */
  templateId?: IpTemplateId
}

const MAX_SECTIONS = 10
const MIN_SECTIONS = 3
// 推理模型会先消耗大量 reasoning token，额度给小会截断正文
const GROUP_ARTICLE_MAX_TOKENS = 12000
const GROUP_VISUALS_MAX_TOKENS = 12000
/** 原文文案样本：优先笔记正文，超长取头尾，保留开头钩子和结尾互动。 */
const SOURCE_TEXT_SAMPLE_CHARS = 4000
const SOURCE_TEXT_EDGE_CHARS = 2000

function sampleSourceText(text: string | undefined): string {
  const trimmed = text?.trim() ?? ''
  if (trimmed.length <= SOURCE_TEXT_SAMPLE_CHARS) return trimmed
  return `${trimmed.slice(0, SOURCE_TEXT_EDGE_CHARS)}\n\n[...中间省略...]\n\n${trimmed.slice(-SOURCE_TEXT_EDGE_CHARS)}`
}

export const GROUP_ARTICLE_SYSTEM_PROMPT = [
  '你是内容改写与组图文案策划专家。用户会提供一组图片反推得到的纯视觉风格、原文文案风格和一个新主题关键词。',
  '请保留原文的叙事语气、标题套路、段落节奏、情绪强度和结尾互动方式，但不要复制原文具体事实、句子、人物身份、场景或剧情。',
  '围绕新关键词写一篇中文文章，并拆成 3 到 10 个适合分别配单幅插画的段落。',
  '每个段落只表达一个清晰观点或动作，方便后续一张图讲清楚；不要写多格分镜、上下分镜或需要拼图的段落。',
  '文章里不要提原创 IP，也不要写角色外观；IP 只用于后续画面。',
  '只输出 JSON，不要 markdown 围栏或解释。结构如下：',
  '{"title":"新文章标题","article":"完整中文文章","sections":[{"title":"段落标题","text":"适合配一张图的段落正文"}]}',
].join('\n')

export const GROUP_VISUALS_SYSTEM_PROMPT = [
  '你是组图分镜与画面提示词专家。用户会提供一篇最终文章、按顺序的分段、一条纯视觉风格 Prompt，以及一个原创 IP 设定。',
  '请为每一个分段写一张单幅插画方案，数量、顺序必须和分段完全一致。',
  'seriesTitle 用中文写整组图的系列标题，6 到 12 个字，从文章标题提炼，不加书名号、不加标点、不照抄长标题。',
  'imageText 用中文写这一张图上要出现的短句，6 到 14 个字，优先写成对仗或口诀式短句，直接对应这一段的核心信息；不加引号、不换行、不堆叠标点。',
  'imageHint 用中文写这一段的画面：IP 在做什么、场景、关键物件、情绪，必须直接对应这一段正文的核心信息。',
  'imagePrompt 用英文写，是一条可直接生图的单幅画面描述：以原创 IP 为画面主角，写清具体动作、场景、道具、构图、光线和情绪；只描述画面，不要写标题、文字、no text、no words 或排版。图上文字由 seriesTitle 和 imageText 单独控制。',
  '禁止复刻原笔记的角色、场景、原构图和原文句子；只继承纯视觉风格。',
  '一段只表达一个核心画面；不要平均分配，也不要把多段塞进一张图。',
  '只输出 JSON，不要 markdown 围栏或解释。结构如下：',
  '{"seriesTitle":"家庭渐好七迹象","sections":[{"id":"分段 id","imageHint":"中文画面提示","imageText":"家渐好，必有话暖","imagePrompt":"English single-panel scene description without text"}]}',
].join('\n')

export interface GroupArticleResult {
  title: string
  article: string
  sections: ReverseArticleSection[]
  warning?: string
}

export interface GroupVisualResult {
  seriesTitle: string
  sections: Array<Pick<ReverseArticleSection, 'id' | 'imageHint' | 'imageText' | 'imagePrompt'>>
  warning?: string
}

interface TextRequestOptions {
  textSettings: IllustrationSettings
  system: string
  user: string
  maxTokens: number
  label: string
  signal?: AbortSignal
  trace?: OperationTrace
}

interface GenerateGroupArticleOptions {
  textSettings: IllustrationSettings
  stylePrompt: string
  articleStyle?: string
  sourceText?: string
  /** 原文标题，用于模仿标题套路 */
  sourceTitle?: string
  suggestedSections?: number
  keywords: string
  signal?: AbortSignal
  trace?: OperationTrace
}

interface GenerateGroupVisualsOptions {
  textSettings: IllustrationSettings
  stylePrompt: string
  ip: GroupPlanIp
  title: string
  article: string
  sections: ReverseArticleSection[]
  signal?: AbortSignal
  trace?: OperationTrace
}

function pick(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

/** 图上文案只保留一行，去掉模型可能加的书名号/引号和多余空白 */
function pickImageText(value: unknown): string {
  return pick(value)
    .replace(/^[《「“"'【]+/, '')
    .replace(/[》」”"'】]+$/, '')
    .replace(/\s+/g, '')
}

async function requestTextJson(options: TextRequestOptions): Promise<string> {
  const base = options.textSettings.textBaseUrl.trim().replace(/\/+$/, '')
  if (!base) throw new Error('还没有配置文本端点')
  const choice = await requestChatJson({
    baseUrl: base,
    apiKey: options.textSettings.textApiKey,
    model: options.textSettings.textModel,
    messages: [
      { role: 'system', content: options.system },
      { role: 'user', content: options.user },
    ],
    temperature: 0.7,
    maxTokens: options.maxTokens,
    signal: options.signal,
    trace: options.trace,
  })
  if (choice.finishReason === 'length') {
    options.trace?.event('error', 'parse', `${options.label}输出被 max_tokens 截断`)
    throw new Error(`${options.label}输出被 max_tokens 截断，没有生成完整；请重试，或减少分段数量`)
  }
  return contentToText(choice.content)
}

function normalizeArticleSections(raw: unknown): { sections: ReverseArticleSection[]; warning?: string } {
  if (!Array.isArray(raw)) throw new Error('模型返回的 sections 不是数组')
  const sections: ReverseArticleSection[] = []
  for (const entry of raw) {
    if (sections.length >= MAX_SECTIONS) break
    if (typeof entry === 'string') {
      const text = entry.trim()
      if (text) {
        sections.push({ id: uid('rs_'), title: '', text, imageHint: '', imageText: '', imagePrompt: '' })
      }
      continue
    }
    if (!entry || typeof entry !== 'object') continue
    const obj = entry as Record<string, unknown>
    const text = pick(obj.text || obj.content)
    if (!text) continue
    sections.push({
      id: uid('rs_'),
      title: pick(obj.title),
      text,
      imageHint: '',
      imageText: '',
      imagePrompt: '',
    })
  }
  if (sections.length < MIN_SECTIONS) {
    throw new Error(`模型返回的文章段落不足 ${MIN_SECTIONS} 段`)
  }
  return {
    sections,
    warning: Array.isArray(raw) && raw.length > MAX_SECTIONS
      ? `模型返回了超过 ${MAX_SECTIONS} 段，已截取前 ${MAX_SECTIONS} 段`
      : undefined,
  }
}

/** 解析阶段 A：完整文章 + 分段；此时还没有画面提示 */
export function parseGroupArticleText(text: string): GroupArticleResult {
  const content = text.trim()
  if (!content) throw new Error('模型没有返回文章')
  let json: Record<string, unknown>
  try {
    json = extractJson<Record<string, unknown>>(content)
  } catch {
    throw new Error('模型返回的文章不是合法 JSON，请重试')
  }

  const normalized = normalizeArticleSections(json.sections)
  const article = pick(json.article) || normalized.sections.map((section) => section.text).join('\n\n')
  if (!article) throw new Error('模型返回的文章内容为空')

  return {
    title: pick(json.title) || '未命名文章',
    article,
    sections: normalized.sections,
    warning: normalized.warning,
  }
}

/** 解析阶段 B：逐段画面方案；数量、顺序和字段必须完整 */
export function parseGroupVisualsText(text: string, sections: ReverseArticleSection[]): GroupVisualResult {
  const content = text.trim()
  if (!content) throw new Error('模型没有返回画面方案')
  let json: Record<string, unknown>
  try {
    json = extractJson<Record<string, unknown>>(content)
  } catch {
    throw new Error('模型返回的画面方案不是合法 JSON，请重试')
  }

  const seriesTitle = pickImageText(json.seriesTitle || json.series_title || json.imageSeriesTitle)
  if (!seriesTitle) throw new Error('模型返回的画面方案缺少 seriesTitle，请重试')

  const raw = Array.isArray(json.sections)
    ? json.sections
    : Array.isArray(json.visuals)
      ? json.visuals
      : null
  if (!raw) throw new Error('模型返回的画面方案缺少 sections 数组')
  if (raw.length !== sections.length) {
    throw new Error(`模型返回的画面方案数量（${raw.length}）与文章分段（${sections.length}）不一致，请重试`)
  }

  const visuals = raw.map((entry, index) => {
    if (!entry || typeof entry !== 'object') {
      throw new Error(`第 ${index + 1} 段画面方案不是对象，请重试`)
    }
    const obj = entry as Record<string, unknown>
    const imageHint = pick(obj.imageHint || obj.image_hint || obj.hint)
    const imageText = pickImageText(obj.imageText || obj.image_text || obj.textOnImage || obj.overlayText || obj.caption)
    const imagePrompt = pick(obj.imagePrompt || obj.image_prompt || obj.prompt)
    if (!imageHint) throw new Error(`第 ${index + 1} 段缺少 imageHint，请重试`)
    if (!imageText) throw new Error(`第 ${index + 1} 段缺少 imageText，请重试`)
    if (!imagePrompt) throw new Error(`第 ${index + 1} 段缺少 imagePrompt，请重试`)
    return {
      id: sections[index].id,
      imageHint,
      imageText,
      imagePrompt,
    }
  })

  return { seriesTitle, sections: visuals }
}

/** 阶段 A：只生成文章和分段，不生成画面提示 */
export async function generateGroupArticle(options: GenerateGroupArticleOptions): Promise<GroupArticleResult> {
  const keywords = options.keywords.trim()
  if (!options.stylePrompt.trim()) throw new Error('缺少纯视觉风格 Prompt，请先一起反推')
  if (!keywords) throw new Error('请输入新的主题或关键词')

  const sectionHint = options.suggestedSections && Number.isFinite(options.suggestedSections)
    ? `建议拆成约 ${options.suggestedSections} 段，但以文章内容为准。`
    : '请根据文章内容决定段数。'
  const sourceSample = sampleSourceText(options.sourceText)
  const user = [
    `新主题关键词：${keywords}`,
    sectionHint,
    `纯视觉风格 Prompt（只用于理解画面节奏，不要把这些风格词写进文章）：\n${options.stylePrompt.trim()}`,
    `原文标题：${options.sourceTitle?.trim() || '未提供'}`,
    `原文文案风格总结：\n${options.articleStyle?.trim() || '未提供，请从原文文案中概括。'}`,
    `原文文案样本（优先笔记正文；仅用于模仿语气、标题套路、段落节奏和结尾互动；禁止复用其中的人物、事实、剧情和句子）：\n${sourceSample || '未提供。'}`,
    '请输出完整文章和分段 JSON。',
  ].join('\n\n')

  const text = await requestTextJson({
    textSettings: options.textSettings,
    system: GROUP_ARTICLE_SYSTEM_PROMPT,
    user,
    maxTokens: GROUP_ARTICLE_MAX_TOKENS,
    label: '文章',
    signal: options.signal,
    trace: options.trace,
  })
  return parseGroupArticleText(text)
}

/** 阶段 B：基于最终文章分段 + 原创 IP 生成每段画面方案 */
export async function generateGroupVisuals(options: GenerateGroupVisualsOptions): Promise<GroupVisualResult> {
  if (!options.stylePrompt.trim()) throw new Error('缺少纯视觉风格 Prompt，请先一起反推')
  if (options.sections.length === 0) throw new Error('文章还没有分段，请先生成完整文章')
  if (!options.ip.name.trim()) throw new Error('请先在 IP 工坊冻结并选择一个 IP 原型')

  const sectionLines = options.sections
    .map((section, index) => [
      `${index + 1}. id=${section.id}`,
      `标题：${section.title || '未命名段落'}`,
      `正文：${section.text}`,
    ].join('\n'))
    .join('\n\n')
  const template = isIpTemplateId(options.ip.templateId) ? getIpTemplate(options.ip.templateId) : undefined
  const ipLines = [
    `名称：${options.ip.name}`,
    options.ip.brief && `身份/气质：${options.ip.brief}`,
    options.ip.appearance && `外观：${options.ip.appearance}`,
    options.ip.outfit && `服装：${options.ip.outfit}`,
    options.ip.colors && `配色：${options.ip.colors}`,
    options.ip.personality && `性格：${options.ip.personality}`,
    template && buildTemplateIdentityBlock(template),
    template && buildTemplateStyleBlock(template),
    template && '画面方案必须锁定模板中的角色、服装、配色比例和画风；每段只改变场景与动作。',
  ]
    .filter(Boolean)
    .join('\n')

  const user = [
    `文章标题：${options.title || '未命名文章'}`,
    `完整文章：\n${options.article}`,
    `分段（必须逐段对应，共 ${options.sections.length} 段）：\n${sectionLines}`,
    `纯视觉风格 Prompt：\n${options.stylePrompt.trim()}`,
    `原创 IP 设定：\n${ipLines}`,
    [
      `请输出 1 条 seriesTitle 和 ${options.sections.length} 段画面方案 JSON。`,
      '每段一张单幅插画，IP 是画面主角，但不要把 IP 画成多视图设定表或拼图。',
      'seriesTitle 是整组图顶部固定标题，6-12 个中文字，不加书名号和标点。',
      'imageText 是这一张图上的中文短句，6-14 个字，直接对应这一段核心；imageHint 用中文，imagePrompt 用英文。',
      'imagePrompt 只描述画面，不要写文字、标题、no text、no words 或排版。',
      '不要复刻原笔记的角色、场景、原构图或原文句子。',
    ].join('\n'),
  ].join('\n\n')

  const text = await requestTextJson({
    textSettings: options.textSettings,
    system: GROUP_VISUALS_SYSTEM_PROMPT,
    user,
    maxTokens: GROUP_VISUALS_MAX_TOKENS,
    label: '画面方案',
    signal: options.signal,
    trace: options.trace,
  })
  return parseGroupVisualsText(text, options.sections)
}

export { MAX_SECTIONS, MIN_SECTIONS, SOURCE_TEXT_SAMPLE_CHARS }
