/** 链接拆解再生成：把逐图 OCR 整理成画面描述，再调用图片模型逐图生成。 */
import { ENDPOINTS } from '../endpoints.ts'
import { AppError } from '../errors.ts'
import type { NoteImageContent } from '../noteContent.ts'
import type { ChatContentPart, ChatMessage } from '../openai'
import { extractJson } from '../openai/extract-json.ts'
import { imageToDataUrl, streamImage } from '../openai/images.ts'
import { type ChatJsonProgress, chatJson } from '../openai/json.ts'
import { stripAuthorLines } from './author-filter.ts'
import { parseCoverBrief } from './cover-brief.ts'
import type { GenerationConfig, LinkCoverBrief, LinkImagePlan, LinkSource } from './types'

export type { GenerationConfig } from './types'
export { DEFAULT_GENERATION_CONFIG } from './types'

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

function parsePlans(raw: string, author: string, terms: string[]): ImagePlanDraft[] {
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
    plans.push({ index: Math.trunc(index), illustration, textLines: stripAuthorLines(textLines, author, terms) })
  }
  if (plans.length === 0) throw new AppError({ kind: 'validation', message: '模型没有返回可用的生成计划' })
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
    { baseUrl: ENDPOINTS.text.baseUrl },
    {
      model: ENDPOINTS.text.model,
      messages,
      temperature: 0.3,
      maxTokens: 4_000,
      stream: true,
    },
    {
      baseMaxTokens: 4_000,
      maxMaxTokens: 8_000,
      parse: (raw) => parsePlans(raw, input.source.author, terms),
      signal: input.signal,
      onProgress: input.onProgress,
      connectTimeoutMs: 120_000,
      idleTimeoutMs: 180_000,
      logLabel: '链接拆解·生成计划',
    },
  )
  return result.data
}

const COVER_SYSTEM_PROMPT = `你在给小红书图文笔记做发布前的封面策划。用户会给你原笔记的标题、标签、正文片段、摘要，以及原封面上的文字和画面描述。
输出 JSON：
{
  "titles": ["三条标题"],
  "coverLines": [
    { "role": "title", "text": "重写的主标题" },
    { "role": "series", "text": "原封面的系列名" },
    { "role": "badge", "text": "原封面的期数或条数" }
  ],
  "coverVisual": "原封面的主体清单",
  "hook": "正文第一句",
  "caption": ["正文第一段", "正文第二段"],
  "cta": "结尾引导",
  "tags": ["五个发布标签"]
}
规则：
- titles 每条不超过 20 个汉字，必须落在「真实素材」里的一条事实上：可以原样引用，也可以围绕该事实提问；不许引入素材没有的数字、人物、结论。
- 三条标题基于不同事实；素材不足时直接用事实原句，不要硬凑清单或编造数字。
- titles 里的数字只能来自素材或「本期条数」；没给就不要写「N个/N条/第N条」。
- coverLines 是真正画进封面的行，2-4 行，每行不超过 24 字，顺序就是从上到下的版式顺序。
- coverLines 里 title 只放主标题，**不要写「N条」**；badge 只写期数（第X集/第X期），**不要写本期条数**，条数由系统从正文统计后补充。
- 原封面已有的系列名、期数、副标题必须原样保留，只允许重写 role 为 title 的那一行；不许删掉原封面上的信息。
- 系列名只写一行，不要中英文各写一遍；英文副标放 subtitle。
- coverVisual 保留原封面的 3-6 个主体和构图，列成清单，不要只写一个主体，不要写文字。
- hook 是一句让人继续往下看的话，不超过 30 字。
- caption 是 2-4 段可直接发布的正文：第一段承接封面主张、不要重复 hook，中间段只挑原内容里最反常识的 2-3 条展开，最后一段留一个可讨论的问题；总字数不超过 300 字，不编造原文没有的事实。
- cta 是一句引导互动或看合集的话，不超过 20 字。
- tags 共 5 个，按固定顺序输出：第 1 个是系列词（形如「50个反常识冷知识」，不带 #），第 2 个是泛词，第 3-5 个是长尾或场景词；不要重复、不要品牌名、不要蹭无关热词。
- 不要出现作者名、账号名、平台名，不要编造数据或事实。
- 只输出 JSON，不要 Markdown 代码块或解释。`

/** 一次文本调用产出封面标题、封面文案和正文首尾句。 */
export async function buildCoverBrief(input: {
  source: LinkSource
  summary?: string
  paragraphs?: string[]
  /** 原封面 OCR 出来的文字行 */
  coverText?: string[]
  /** 原封面的画面描述 */
  coverDescription?: string
  /** 从正文编号统计出的本期条数；null 表示数不出来，不能编 */
  episodeCount?: number | null
  /** 正文里可直接引用的事实行 */
  facts?: string[]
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
        `原标题：${input.source.title || '未提供'}`,
        `标签：${input.source.tags.length > 0 ? input.source.tags.join('、') : '无'}`,
        `摘要：${input.summary?.trim() || '无'}`,
        '原封面文字：',
        (input.coverText ?? []).filter(Boolean).slice(0, 12).join('\n') || '无',
        '原封面画面：',
        input.coverDescription?.trim() || '无',
        `本期条数：${input.episodeCount ? `${input.episodeCount} 条（已从正文编号统计）` : '未统计，不要写具体条数或第N条'}`,
        '真实素材（标题只能基于这些事实）：',
        (input.facts ?? []).length > 0 ? (input.facts ?? []).map((fact) => `- ${fact}`).join('\n') : '无',
        '正文片段：',
        (input.paragraphs ?? []).filter(Boolean).slice(0, 8).join('\n') || '无',
      ].join('\n'),
    },
  ]
  const result = await chatJson(
    { baseUrl: ENDPOINTS.text.baseUrl },
    {
      model: ENDPOINTS.text.model,
      messages: [
        { role: 'system', content: COVER_SYSTEM_PROMPT },
        { role: 'user', content },
      ],
      temperature: 0.7,
      maxTokens: 1_200,
      stream: true,
    },
    {
      baseMaxTokens: 1_200,
      maxMaxTokens: 2_400,
      parse: parseCoverBrief,
      signal: input.signal,
      onProgress: input.onProgress,
      connectTimeoutMs: 120_000,
      idleTimeoutMs: 180_000,
      logLabel: '链接拆解·封面建议',
    },
  )
  return result.data
}

/** 拼单张图的生图提示词：画风 + 画面 + 要绘制的文字 + 署名。 */
export function buildLinkImagePrompt(
  source: LinkSource,
  plan: LinkImagePlan,
  config: GenerationConfig,
  language: LinkImageLanguage = 'zh',
  title?: string,
  authorTerms: string[] = [],
  variant: 'page' | 'cover' = 'page',
  referenceUsed = config.useReference,
): string {
  const lines = stripAuthorLines(plan.textLines, source.author, authorTerms)
  const quoted = lines.map((line) => `「${line}」`).join('\n')
  const english = language === 'en'
  const topic = title?.trim() || source.title || (english ? 'illustrated note' : '生活科普')
  const signature = config.signature.trim()
  const signatureKey = signature.replace(/^@/, '').replace(/\s+/g, '').toLowerCase()
  // 署名本身允许出现，其余账号和署名都进负面约束。
  const banned = authorTerms
    .map((term) => term.trim())
    .filter((term) => term && term.replace(/^@/, '').replace(/\s+/g, '').toLowerCase() !== signatureKey)
  const bannedLine =
    banned.length > 0 ? `不要出现这些账号或署名：${banned.map((term) => `「${term}」`).join('、')}。` : ''
  const signatureLine = signature
    ? `署名：画面右下角固定绘制「${signature}」，字号小于正文，颜色低调；除这一行外不要出现任何账号、水印、logo、二维码。`
    : '署名：不要绘制任何账号、作者署名、水印、logo、二维码。'
  const cover = variant === 'cover'
  return [
    english
      ? `竖版英文图文笔记${cover ? '封面' : '内容页'}，尺寸 ${config.size}，主题：${topic}。`
      : `竖版中文图文笔记${cover ? '封面' : '内容页'}，尺寸 ${config.size}，主题：${topic}。`,
    config.styleNote.trim() ? `画风：${config.styleNote.trim()}。` : '画风：干净的手绘插画，柔和配色，纸张质感。',
    `画面：${plan.illustration ? plan.illustration.replace(/[。.]$/, '') : '根据下方文字内容绘制相关场景'}。`,
    cover ? '封面要求：保留原封面上的主体清单和构图，主体 3-6 个，排布有层次，不要只画一个。' : '',
    '画面上必须出现的文字，逐行如下，每一行都必须与给定内容完全一致：',
    quoted || '（本页无文字，只绘制插画）',
    '文字规则：',
    english ? '- 全部使用英文，无衬线字体，字形清晰完整。' : '- 全部使用简体中文，黑体字，笔画清楚，字形完整。',
    cover
      ? '- 文字按从上到下分 2-4 行：第 1 行主标题最大，第 2 行副标题/系列次之，其余行（条数/期数）最小。'
      : '- 所有文字按给定顺序从上到下排列，第一行字号稍大，其余各行字号一致。',
    '- 每一行必须逐字匹配，不要增加、删除、替换任何字，不要改写或缩写。',
    cover
      ? '- 插画内不要写任何字：瓶身/包装/屏幕/报纸/招牌/图示标注/编号/漂浮数字都用图形、颜色或图标表达，只有上面列出的标题行和署名可以有文字。'
      : '',
    '负面约束：不要出现引号、水印、logo、二维码、账号名、标签、图示标注、额外说明文字。',
    bannedLine,
    signatureLine,
    referenceUsed ? '只参考原图的构图和画风，不要复刻原图中的文字、标签、标注、署名和水印。' : '',
    cover
      ? '版式：顶部标题区、中部插画区、右下角署名；留足安全边距，文字与插画分区，不要遮挡主体。'
      : '版式：文字清晰可读，与插画分区排布，不要遮挡主体。',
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
  title?: string
  authorTerms?: string[]
  /** page 是内容页，cover 走封面版式 */
  variant?: 'page' | 'cover'
  /** 覆盖配置里的参考图开关，封面用它默认打开原图参考 */
  useReference?: boolean
  referenceDataUrl?: string
  signal?: AbortSignal
  onPartial?: (dataUrl: string) => void
}): Promise<GenerateImageResult> {
  if (!ENDPOINTS.image.baseUrl || !ENDPOINTS.image.model) {
    throw new AppError({ kind: 'validation', message: '未配置图片模型，无法生成' })
  }
  const useReference = (input.useReference ?? input.config.useReference) && Boolean(input.referenceDataUrl)
  const prompt = buildLinkImagePrompt(
    input.source,
    input.plan,
    input.config,
    input.language ?? 'zh',
    input.title,
    input.authorTerms ?? [],
    input.variant ?? 'page',
    useReference,
  )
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
