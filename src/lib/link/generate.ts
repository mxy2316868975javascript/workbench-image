/** 链接拆解再生成：把逐图 OCR 整理成画面描述，再调用图片模型逐图生成。 */
import { ENDPOINTS } from '../endpoints.ts'
import { AppError } from '../errors.ts'
import type { NoteImageContent } from '../noteContent.ts'
import type { ChatContentPart, ChatMessage } from '../openai'
import { extractJson } from '../openai/extract-json.ts'
import { imageToDataUrl, streamImage } from '../openai/images.ts'
import { type ChatJsonProgress, chatJson } from '../openai/json.ts'
import { stripAuthorLines } from './author-filter.ts'
import type { LinkImagePlan, LinkSource } from './types'

export interface GenerationConfig {
  /** 画风补充，例如「手绘插画、牛皮纸底色」 */
  styleNote: string
  /** 是否把对应原图作为参考图传给生图模型 */
  useReference: boolean
  /** 生图尺寸，默认竖版 */
  size: string
}

export const DEFAULT_GENERATION_CONFIG: GenerationConfig = {
  styleNote: '',
  useReference: false,
  size: '1024x1536',
}

export type LinkImageLanguage = 'zh' | 'en'

export interface ImagePlanDraft {
  index: number
  illustration: string
  textLines: string[]
}

function imageDigest(image: NoteImageContent): string {
  const lines = image.textBlocks.map((block) => `[${block.type}] ${block.text}`).join('\n')
  return [
    `第 ${image.index + 1} 页（${image.role}）`,
    `文字：\n${lines || '无'}`,
    `画面：${image.description || '无'}`,
    `画风：${image.style || '无'}`,
  ].join('\n')
}

const PLAN_SYSTEM_PROMPT = `你在把图文笔记的每一页改写成新的插画页。
用户会给你每一页 OCR 出的文字和画面描述。请为每一页整理：
{
  "plans": [
    { "index": 0, "illustration": "画面描述", "textLines": ["要画在图上的文字"] }
  ]
}
规则：
- textLines 只保留原文里真实出现的文字，不改写、不总结、不补写。
- 一页里的文字按原顺序拆成短行，每行不超过 24 个字。
- illustration 描述画面主体、构图和配色，不要重复文字内容。
- index 与输入页序号一致，不要漏页。
- 不要输出任何作者署名、账号名、水印、logo、@用户名；原文出现时直接剔除，不要写进 textLines。
- 只输出 JSON，不要 Markdown 代码块或解释。`

function parsePlans(raw: string, author: string): ImagePlanDraft[] {
  const value = extractJson(raw)
  const record = typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {}
  const list = Array.isArray(record.plans) ? record.plans : []
  const plans: ImagePlanDraft[] = []
  for (const item of list) {
    if (typeof item !== 'object' || item === null) continue
    const entry = item as Record<string, unknown>
    const index = Number(entry.index)
    if (!Number.isFinite(index) || index < 0) continue
    const illustration = typeof entry.illustration === 'string' ? entry.illustration.trim().slice(0, 600) : ''
    const textLines = Array.isArray(entry.textLines)
      ? entry.textLines
          .filter((line): line is string => typeof line === 'string')
          .map((line) => line.trim().slice(0, 60))
          .filter(Boolean)
          .slice(0, 40)
      : []
    plans.push({ index: Math.trunc(index), illustration, textLines: stripAuthorLines(textLines, author) })
  }
  if (plans.length === 0) throw new AppError({ kind: 'validation', message: '模型没有返回可用的生成计划' })
  return plans.sort((a, b) => a.index - b.index)
}

/** 一次文本调用整理所有图的画面描述和图上文字。 */
export async function buildImagePlans(input: {
  source: LinkSource
  images: NoteImageContent[]
  signal?: AbortSignal
  onProgress?: (progress: ChatJsonProgress) => void
}): Promise<ImagePlanDraft[]> {
  if (!ENDPOINTS.text.baseUrl || !ENDPOINTS.text.model) {
    throw new AppError({ kind: 'validation', message: '未配置文本模型，无法整理图片内容' })
  }
  const content: ChatContentPart[] = [
    {
      type: 'text',
      text: [
        `标题：${input.source.title || '未提供'}`,
        `作者：${input.source.author || '未提供'}`,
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
    { baseUrl: ENDPOINTS.text.baseUrl },
    {
      model: ENDPOINTS.text.model,
      messages,
      temperature: 0.3,
      maxTokens: 4_000,
      stream: false,
    },
    {
      baseMaxTokens: 4_000,
      maxMaxTokens: 8_000,
      parse: (raw) => parsePlans(raw, input.source.author),
      signal: input.signal,
      onProgress: input.onProgress,
      connectTimeoutMs: 60_000,
      idleTimeoutMs: 180_000,
      logLabel: '链接拆解·生成计划',
    },
  )
  return result.data
}

/** 拼单张图的生图提示词：画风 + 画面 + 要绘制的文字。 */
export function buildLinkImagePrompt(
  source: LinkSource,
  plan: LinkImagePlan,
  config: GenerationConfig,
  language: LinkImageLanguage = 'zh',
): string {
  const lines = stripAuthorLines(plan.textLines, source.author)
  const quoted = lines.map((line) => `「${line}」`).join('\n')
  const english = language === 'en'
  return [
    english
      ? `竖版英文科普图文卡片，尺寸 ${config.size}，主题：${source.title || '生活科普'}。`
      : `竖版中文科普图文卡片，尺寸 ${config.size}，主题：${source.title || '生活科普'}。`,
    config.styleNote.trim() ? `画风：${config.styleNote.trim()}。` : '画风：干净的手绘插画，柔和配色，纸张质感。',
    `画面：${plan.illustration ? plan.illustration.replace(/[。.]$/, '') : '根据下方文字内容绘制相关场景'}。`,
    '画面上必须出现的文字，逐行如下，每一行都必须与给定内容完全一致：',
    quoted || '（本页无文字，只绘制插画）',
    '文字规则：',
    english ? '- 全部使用英文，无衬线字体，字形清晰完整。' : '- 全部使用简体中文，黑体字，笔画清楚，字形完整。',
    '- 所有文字按给定顺序从上到下排列，第一行字号稍大，其余各行字号一致。',
    '- 每一行必须逐字匹配，不要增加、删除、替换任何字，不要改写或缩写。',
    '负面约束：不要出现引号、水印、logo、二维码、账号名、作者署名、额外说明文字。',
    config.useReference ? '只参考原图的构图和画风，不要复刻原图中的文字、署名和水印。' : '',
    '版式：文字清晰可读，与插画分区排布，不要遮挡主体。',
  ]
    .filter(Boolean)
    .join('\n')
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
  language?: LinkImageLanguage
  referenceDataUrl?: string
  signal?: AbortSignal
  onPartial?: (dataUrl: string) => void
}): Promise<GenerateImageResult> {
  if (!ENDPOINTS.image.baseUrl || !ENDPOINTS.image.model) {
    throw new AppError({ kind: 'validation', message: '未配置图片模型，无法生成' })
  }
  const prompt = buildLinkImagePrompt(input.source, input.plan, input.config, input.language ?? 'zh')
  const useReference = input.config.useReference && Boolean(input.referenceDataUrl)
  const referenceImages = useReference
    ? [{ dataUrl: input.referenceDataUrl as string, name: `source-${input.plan.index + 1}.webp` }]
    : undefined

  const events = streamImage(
    { baseUrl: ENDPOINTS.image.baseUrl, apiKey: '' },
    {
      model: ENDPOINTS.image.model,
      prompt,
      n: 1,
      size: input.config.size,
      partialImages: 3,
      referenceImages,
      referenceMode: ENDPOINTS.image.refMode,
      inputFidelity: useReference && ENDPOINTS.image.refMode === 'edits' ? 'high' : undefined,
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
    return { dataUrl, prompt, seed }
  }
  throw new AppError({ kind: 'network', message: '图片模型没有返回图片' })
}
