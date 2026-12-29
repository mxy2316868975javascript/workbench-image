/** 链接拆解再生成：把逐图 OCR 整理成画面描述，再调用图片模型逐图生成。 */
import { ENDPOINTS } from '../endpoints.ts'
import { AppError } from '../errors.ts'
import { fitImageDataUrlToSize } from '../image-data.ts'
import type { NoteImageContent } from '../noteContent.ts'
import type { ChatContentPart, ChatMessage } from '../openai'
import { extractJson } from '../openai/extract-json.ts'
import { imageToDataUrl, streamImage } from '../openai/images.ts'
import { type ChatJsonProgress, chatJson } from '../openai/json.ts'
import { parseCoverBrief, stripEpisodeCountLabel } from './cover-brief.ts'
import { buildCoverRetryPrompt, buildCoverSystemPrompt } from './cover-prompt.ts'
import { buildLinkImagePrompt, surfaceVariationHint } from './image-prompt.ts'
import { parsePageContent, quoteCardPanelCount } from './page-structure.ts'
import {
  buildOptimizePromptMessages,
  type LinkPromptOverrides,
  type OptimizedLinkPrompt,
  type OptimizeLinkImagePromptInput,
  parseOptimizedLinkPrompt,
  RETRY_PROMPT_LIMITS,
} from './policy-retry.ts'
import { cleanLinkSource, stripHashtags, XHS_PUBLISH_SPEC } from './publish-spec.ts'
import { applyQuoteCardFrame } from './quote-card-frame.ts'
import type { GenerationConfig, LinkCoverBrief, LinkImagePlan, LinkPageStructure, LinkSource } from './types'

export { drawableImageLines } from './image-prompt.ts'

export interface ImagePlanDraft {
  index: number
  illustration: string
  textLines: string[]
  structure: LinkPageStructure
}

function imageDigest(image: NoteImageContent): string {
  const lines = image.textBlocks.map((block) => `[${block.type}] ${block.text}`).join('\n')
  return [
    `第 ${image.index + 1} 页（${image.role}）`,
    `文字：\n${lines || '无'}`,
    `原图画面（用于提取版式结构，不要照抄细节）：${image.description || '无'}`,
    `原图画风（仅供理解，不要复刻）：${image.style || '无'}`,
    `表面变化方向：${surfaceVariationHint(image.index)}`,
  ].join('\n')
}

const PLAN_SYSTEM_PROMPT = `你在把图文笔记的每一页整理成保持原版式的内容页插画计划。
用户会给你每一页 OCR 出的文字和原图画面描述。请为每一页整理：
{
  "plans": [
    {
      "index": 0,
      "structure": {
        "layout": "原图版式，例如单幅 / 上下两格 / 左右分栏 / 多格网格",
        "panelCount": 2,
        "panels": [
          { "position": "上格", "content": "该格原图主体与场景，保留主体分配" },
          { "position": "下格", "content": "该格原图主体与场景，保留主体分配" }
        ],
        "textPlacement": "文字在每格顶部 / 底部 / 左侧等"
      },
      "textLines": [
        { "panel": 0, "text": "第一行文字" },
        { "panel": 1, "text": "第二行文字" }
      ],
      "illustration": "保持分格不变、只重绘背景配色道具材质等表面的画面方案"
    }
  ]
}
规则：
- structure 必须忠实提取原图版式：layout、panelCount、panels、textPlacement 都来自原图，不能改动分格数量、分割方式、文字区位置和阅读顺序；panel.content 写该格原图的主体/场景分配。
- textLines 是对象数组，按画面阅读顺序排列；每项固定为 {"panel": 分格下标, "text": "一行文字"}。panel 是 structure.panels 里从 0 开始的下标，每行文字必须且只能选择其中一个 panel；不要输出字符串数组，也不要在 structure 里写 textLineIndexes。
- 一页里的文字按原顺序拆成短行，每行不超过 24 个字；textLines 只保留原文里真实出现的文字，不改写、不总结、不补写。
- illustration 是表面重绘方案：保持 structure 的版式和每格主体分配不变，必须写全该页的主体与动作、关键道具、环境装饰和背景细节，并体现前景/中景/背景层次与光影；用顿号或逗号分隔成可拆清单的短语（例如「主体A做动作、关键道具1、关键道具2、环境装饰1、背景细节1」）；不能改变分格数量或位置，不能移动文字区，也不能只做换色版。
- 每页要落实「表面变化方向」；原图画面描述只用来提取结构和理解内容，不能照抄原图细节。
- index 与输入页序号一致，不要漏页。
- 不要输出任何作者署名、账号名、水印、logo、@用户名；原文出现时直接剔除，不要写进 textLines。
- 只输出 JSON，不要 Markdown 代码块或解释。`

function parsePlans(raw: string, author: string, terms: string[], images: NoteImageContent[]): ImagePlanDraft[] {
  const value = extractJson(raw)
  const record = typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {}
  const list = Array.isArray(record.plans) ? record.plans : []
  const expected = new Map(images.map((image) => [image.index, image]))
  const plans: ImagePlanDraft[] = []
  for (const item of list) {
    if (typeof item !== 'object' || item === null) continue
    const entry = item as Record<string, unknown>
    const index = Number(entry.index)
    if (!Number.isFinite(index) || index < 0) continue
    const pageIndex = Math.trunc(index)
    const illustration = typeof entry.illustration === 'string' ? entry.illustration.trim().slice(0, 600) : ''
    const parsed = parsePageContent({ structure: entry.structure, textLines: entry.textLines }, author, terms)
    const sourceImage = expected.get(pageIndex)
    if (sourceImage?.textBlocks.some((block) => block.text.trim()) && parsed.textLines.length === 0) {
      throw new AppError({ kind: 'validation', message: `画面计划第 ${pageIndex + 1} 页没有保留 OCR 文字` })
    }
    plans.push({ index: pageIndex, illustration, textLines: parsed.textLines, structure: parsed.structure })
  }
  if (plans.length === 0) throw new AppError({ kind: 'validation', message: '模型没有返回可用的生成计划' })
  const missing = images.map((image) => image.index).filter((index) => !plans.some((plan) => plan.index === index))
  if (missing.length > 0) {
    throw new AppError({
      kind: 'validation',
      message: `画面计划缺少第 ${missing.map((index) => index + 1).join('、')} 页，可能输出被截断`,
    })
  }
  return plans.sort((a, b) => a.index - b.index)
}

/** 一次文本调用整理所有图的画面描述和图上文字。 */
export async function buildImagePlans(input: {
  source: LinkSource
  images: NoteImageContent[]
  /** 源笔记里的作者名和账号，用于剔除图上文字 */
  authorTerms?: string[]
  signal?: AbortSignal
  onProgress?: (progress: ChatJsonProgress) => void
}): Promise<ImagePlanDraft[]> {
  if (!ENDPOINTS.text.baseUrl || !ENDPOINTS.text.model) {
    throw new AppError({ kind: 'validation', message: '未配置文本模型，无法整理图片内容' })
  }
  const terms = input.authorTerms ?? []
  const content: ChatContentPart[] = [
    {
      type: 'text',
      text: [
        `标题：${input.source.title || '未提供'}`,
        `标签：${input.source.tags.length > 0 ? input.source.tags.join('、') : '无'}`,
        '逐页内容：',
        input.images.map(imageDigest).join('\n\n'),
      ].join('\n'),
    },
  ]
  const messages: ChatMessage[] = [
    { role: 'system', content: PLAN_SYSTEM_PROMPT },
    { role: 'user', content },
  ]
  const result = await chatJson(
    { baseUrl: ENDPOINTS.text.baseUrl, apiKey: ENDPOINTS.text.apiKey },
    {
      model: ENDPOINTS.text.model,
      messages,
      temperature: 0.3,
      maxTokens: 8_000,
      stream: true,
      extra: { thinking: { type: 'disabled' } },
    },
    {
      baseMaxTokens: 8_000,
      maxMaxTokens: 16_000,
      retryPrompt:
        '上次输出不完整或被截断。请输出完整的 JSON，覆盖所有页，每页都要有 structure（layout/panelCount/panels/textPlacement）、按阅读顺序排列的 textLines 对象数组（每项 {panel, text}）和 illustration。',
      parse: (raw) => parsePlans(raw, input.source.author, terms, input.images),
      signal: input.signal,
      onProgress: input.onProgress,
      connectTimeoutMs: 120_000,
      idleTimeoutMs: 180_000,
      logLabel: '链接拆解·生成计划',
    },
  )
  return result.data
}

/** 一次文本调用产出封面标题、封面文案和正文首尾句。 */
export async function buildCoverBrief(input: {
  source: LinkSource
  summary?: string
  paragraphs?: string[]
  /** 原封面 OCR 出来的文字行 */
  coverText?: string[]
  /** 原封面的画面描述 */
  coverDescription?: string
  /** 从正文编号统计出的条数，仅用于校准候选标题里的数字；不写进封面文案 */
  episodeCount?: number | null
  /** 正文里可直接引用的事实行 */
  facts?: string[]
  /** 封面 3 秒钩子模式：仅在开启时追加钩子规则 */
  coverHook?: boolean
  signal?: AbortSignal
  onProgress?: (progress: ChatJsonProgress) => void
}): Promise<LinkCoverBrief> {
  if (!ENDPOINTS.text.baseUrl || !ENDPOINTS.text.model) {
    throw new AppError({ kind: 'validation', message: '未配置文本模型，无法生成封面建议' })
  }
  const content: ChatContentPart[] = [
    {
      type: 'text',
      text: [
        `原标题：${cleanLinkSource({ title: input.source.title, caption: input.source.caption, tags: input.source.tags }).title || '未提供'}`,
        `标签：${cleanLinkSource({ title: input.source.title, caption: input.source.caption, tags: input.source.tags }).tags.join('、') || '无'}`,
        `摘要：${input.summary?.trim() || '无'}`,
        '原封面文字：',
        (input.coverText ?? [])
          .map((line) => stripEpisodeCountLabel(stripHashtags(line)))
          .filter(Boolean)
          .slice(0, 12)
          .join('\n') || '无',
        '原封面画面（仅供理解题材，不要照抄构图）：',
        input.coverDescription?.trim() || '无',
        `正文编号条数（仅用于校准标题里的数字，禁止写进封面文案或输出「本期N条」）：${input.episodeCount ? `${input.episodeCount} 条（已从正文编号统计）` : '未统计，不要写具体条数或第N条'}`,
        '真实素材（标题只能基于这些事实）：',
        (input.facts ?? []).length > 0
          ? (input.facts ?? []).map((fact) => `- ${stripHashtags(fact)}`).join('\n')
          : '无',
        '正文片段：',
        (input.paragraphs ?? [])
          .map((line) => stripHashtags(line))
          .filter(Boolean)
          .slice(0, 8)
          .join('\n') || '无',
      ].join('\n'),
    },
  ]
  const result = await chatJson(
    { baseUrl: ENDPOINTS.text.baseUrl, apiKey: ENDPOINTS.text.apiKey },
    {
      model: ENDPOINTS.text.model,
      messages: [
        { role: 'system', content: buildCoverSystemPrompt({ coverHook: input.coverHook }) },
        { role: 'user', content },
      ],
      temperature: 0.7,
      maxTokens: 3_000,
      stream: true,
      extra: { thinking: { type: 'disabled' } },
    },
    {
      baseMaxTokens: 3_000,
      maxMaxTokens: 6_000,
      parse: parseCoverBrief,
      retryPrompt: buildCoverRetryPrompt({ coverHook: input.coverHook }),
      signal: input.signal,
      onProgress: input.onProgress,
      connectTimeoutMs: 120_000,
      idleTimeoutMs: 180_000,
      logLabel: '链接拆解·封面建议',
    },
  )
  return result.data
}

/** 让文本模型改写主题、画面和画风描述；重试模式会结合失败原因重写并丰富画面。 */
export async function optimizeLinkImagePrompt(input: OptimizeLinkImagePromptInput): Promise<OptimizedLinkPrompt> {
  if (!ENDPOINTS.text.baseUrl || !ENDPOINTS.text.model) {
    throw new AppError({ kind: 'validation', message: '未配置文本模型，无法 AI 优化提示词' })
  }
  const messages = buildOptimizePromptMessages(input)
  const content: ChatContentPart[] = [{ type: 'text', text: messages.user }]
  const result = await chatJson(
    { baseUrl: ENDPOINTS.text.baseUrl, apiKey: ENDPOINTS.text.apiKey },
    {
      model: ENDPOINTS.text.model,
      messages: [
        { role: 'system', content: messages.system },
        { role: 'user', content },
      ],
      temperature: input.purpose === 'retry' ? 0.4 : 0.3,
      maxTokens: messages.maxTokens,
      extra: { thinking: { type: 'disabled' } },
    },
    {
      baseMaxTokens: messages.maxTokens,
      maxMaxTokens: messages.maxMaxTokens,
      parse: (raw) =>
        parseOptimizedLinkPrompt(raw, {
          limits: input.purpose === 'retry' ? RETRY_PROMPT_LIMITS : undefined,
          forbiddenTerms: input.forbiddenTerms,
        }),
      signal: input.signal,
      connectTimeoutMs: 60_000,
      idleTimeoutMs: 120_000,
      logLabel: input.purpose === 'retry' ? '链接拆解·重试改写提示词' : '链接拆解·AI 优化提示词',
    },
  )
  return result.data
}

export interface GenerateImageResult {
  dataUrl: string
  prompt: string
  seed: number | null
}

/** 生成一张图；返回 data URL，由调用方落库。 */
export async function generateLinkImage(input: {
  source: LinkSource
  plan: LinkImagePlan
  config: GenerationConfig
  title?: string
  authorTerms?: string[]
  /** page 是内容页，cover 走封面版式 */
  variant?: 'page' | 'cover'
  /** 覆盖配置里的参考图开关，封面用它默认打开原图参考 */
  useReference?: boolean
  /** 单个参考图（旧调用/单来源卡片） */
  referenceDataUrl?: string
  /** 多参考图（双来源卡片，按上格→下格来源去重顺序） */
  referenceDataUrls?: string[]
  /** 内容政策拦截后由文本模型优化出的主题/画面/画风覆盖，仅用于当次生成 */
  promptOverrides?: LinkPromptOverrides
  signal?: AbortSignal
  onPartial?: (dataUrl: string) => void
}): Promise<GenerateImageResult> {
  if (!ENDPOINTS.image.baseUrl || !ENDPOINTS.image.model) {
    throw new AppError({ kind: 'validation', message: '未配置图片模型，无法生成' })
  }
  const referenceUrls = (input.referenceDataUrls ?? (input.referenceDataUrl ? [input.referenceDataUrl] : []))
    .filter(Boolean)
    .slice(0, 2)
  const useReference = (input.useReference ?? input.config.useReference) && referenceUrls.length > 0
  const prompt = buildLinkImagePrompt(
    input.source,
    input.plan,
    input.config,
    input.title,
    input.authorTerms ?? [],
    input.variant ?? 'page',
    useReference,
    input.promptOverrides,
    referenceUrls.length,
  )
  const referenceImages = useReference
    ? referenceUrls.map((dataUrl, index) => ({ dataUrl, name: `source-${index + 1}.webp` }))
    : undefined

  const events = streamImage(
    { baseUrl: ENDPOINTS.image.baseUrl, apiKey: ENDPOINTS.image.apiKey },
    {
      model: ENDPOINTS.image.model,
      prompt,
      n: 1,
      size: XHS_PUBLISH_SPEC.requestSize,
      partialImages: input.onPartial ? 3 : undefined,
      referenceImages,
      referenceMode: ENDPOINTS.image.refMode,
      inputFidelity: useReference && ENDPOINTS.image.refMode === 'edits' ? 'low' : undefined,
      extra: { response_format: 'b64_json' },
    },
    {
      signal: input.signal,
      connectTimeoutMs: 180_000,
      idleTimeoutMs: 300_000,
      logLabel: `链接拆解·第 ${input.plan.index + 1} 张`,
    },
  )

  let seed: number | null = null
  for await (const event of events) {
    if (event.type === 'done') continue
    const dataUrl = imageToDataUrl(event.image)
    if (!dataUrl) continue
    if (event.type === 'partial') {
      input.onPartial?.(dataUrl)
      continue
    }
    seed = event.image.seed
    const panelCount = quoteCardPanelCount(input.plan.structure)
    const finalDataUrl = panelCount
      ? await applyQuoteCardFrame(dataUrl, panelCount, undefined, {
          includeFooter: input.variant !== 'cover',
        })
      : await fitImageDataUrlToSize(dataUrl, XHS_PUBLISH_SPEC.outputWidth, XHS_PUBLISH_SPEC.outputHeight)
    return { dataUrl: finalDataUrl, prompt, seed }
  }
  throw new AppError({ kind: 'network', message: '图片模型没有返回图片' })
}
