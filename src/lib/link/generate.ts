/** 链接拆解再生成：把逐图 OCR 整理成画面描述，再调用图片模型逐图生成。 */
import { ENDPOINTS } from '../endpoints.ts'
import { AppError } from '../errors.ts'
import type { NoteImageContent } from '../noteContent.ts'
import type { ChatContentPart, ChatMessage } from '../openai'
import { extractJson } from '../openai/extract-json.ts'
import { imageToDataUrl, streamImage } from '../openai/images.ts'
import { type ChatJsonProgress, chatJson } from '../openai/json.ts'
import { stripAuthorLines } from './author-filter.ts'
import { isNoiseCoverLine, parseCoverBrief } from './cover-brief.ts'
import { formatStructureLock, parsePageContent } from './page-structure.ts'
import type { GenerationConfig, LinkCoverBrief, LinkImagePlan, LinkPageStructure, LinkSource } from './types'

export type LinkImageLanguage = 'zh' | 'en'

export interface ImagePlanDraft {
  index: number
  illustration: string
  textLines: string[]
  structure: LinkPageStructure
}

const COVER_VARIATION_HINTS = [
  '近景构图：拉近主体，简化背景，换一个不同于原图的视角',
  '中景构图：把主体放进新的生活化场景，增加新道具和前后景层次',
  '斜俯视或广角构图：突出环境空间，主体用新动作和站位',
  '低角度仰视构图：强化主体气势，换新背景和光影方向',
  '对角线构图：主体偏一侧留出文字区，加入新的环境元素和小装饰',
  '特写加局部场景构图：聚焦一个动作或细节，背景用新色块或新纹样',
]

const PAGE_SURFACE_HINTS = [
  '背景细节：换一组与原图不同的环境元素和小道具，分格和文字位置不变',
  '配色：换一套协调的主色、辅色和光影氛围，版式不动',
  '材质：把纸张、笔触和纹理换成另一种质感，构图不动',
  '角色细节：调整表情、小动作或配饰细节，保持每格位置和朝向不变',
  '装饰：增加少量呼应主题的装饰纹样和前后景层次，不新增分格',
  '光线：改变光源方向和冷暖氛围，保持文字区和主体分配不变',
]

function coverVariationHint(index: number): string {
  return COVER_VARIATION_HINTS[index % COVER_VARIATION_HINTS.length] ?? ''
}

function surfaceVariationHint(index: number): string {
  return PAGE_SURFACE_HINTS[index % PAGE_SURFACE_HINTS.length] ?? ''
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
- illustration 是表面重绘方案：保持 structure 的版式和每格主体分配不变，只更换背景细节、配色、光影、道具、装饰元素、材质笔触和角色表情；不能改变分格数量或位置，不能移动文字区，也不能只做换色版。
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
    { baseUrl: ENDPOINTS.text.baseUrl },
    {
      model: ENDPOINTS.text.model,
      messages,
      temperature: 0.3,
      maxTokens: 8_000,
      stream: true,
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

const COVER_SYSTEM_PROMPT = `你在给小红书图文笔记做发布前的封面策划。用户会给你原笔记的标题、标签、正文片段、摘要，以及原封面上的文字和画面描述。
输出 JSON：
{
  "titles": ["三条标题"],
  "coverLines": [
    { "role": "title", "text": "重写的主标题" },
    { "role": "series", "text": "原封面的系列名" },
    { "role": "badge", "text": "原封面的期数或条数" }
  ],
  "coverVisual": "重新设计的封面画面方案",
  "hook": "正文第一句",
  "caption": ["正文第一段", "正文第二段"],
  "cta": "结尾引导",
  "tags": ["五个发布标签"]
}
规则：
- titles 每条不超过 20 个汉字，必须落在「真实素材」里的一条事实上：可以原样引用，也可以围绕该事实提问；不许引入素材没有的数字、人物、结论。
- 三条标题必须围绕同一个核心事实或主张，只换说法、语气或切入点；不要分别写三条互不相关的事实，否则选中任意一条都会和正文、封面脱节。素材不足时直接用该事实原句，不要硬凑清单或编造数字。
- titles 里的数字只能来自素材或「本期条数」；没给就不要写「N个/N条/第N条」。
- coverLines 是真正画进封面的行，2-4 行，每行不超过 24 字，顺序就是从上到下的版式顺序。
- coverLines 里 title 只放与候选标题同一主张的主标题，**不要写「N条」**；badge 只写期数（第X集/第X期），**不要写本期条数**，条数由系统从正文统计后补充。
- 原封面已有的系列名、期数、副标题必须原样保留，只允许重写 role 为 title 的那一行；不许删掉原封面上的信息。
- 系列名只写一行，不要中英文各写一遍；英文副标放 subtitle。
- coverVisual 是封面插画的新画面方案，不是原封面复述：保留原封面的 3-6 个核心主体（角色或物品），但必须重新设计构图、镜头、场景、背景、配色和装饰元素，不能沿用原封面的分镜、版式或背景；要明确写出新的画面安排，必须给出且不能为空，不要只写一个主体，不要写文字。
- hook 是一句让人继续往下看的话，不超过 30 字。
- caption 是 2-4 段可直接发布的正文：第一段承接标题的同一核心主张、不要重复 hook，中间段先把标题引用的事实展开讲清楚，再补充 1-2 条最反常识的相关事实，最后一段留一个可讨论的问题；总字数不超过 300 字，不编造原文没有的事实。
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
        '原封面画面（仅供理解题材，不要照抄构图）：',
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
      maxTokens: 3_000,
      stream: true,
    },
    {
      baseMaxTokens: 3_000,
      maxMaxTokens: 6_000,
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

/** 旧草稿的计划里可能还残留话题标签/栏目行，生成和校对前统一剔除。 */
export function drawableImageLines(lines: string[]): string[] {
  return lines.filter((line) => line.trim() && !isNoiseCoverLine(line))
}

/** 拼单张图的生图提示词：画风 + 画面 + 要绘制的文字 + 署名。 */
function buildLinkImagePrompt(
  source: LinkSource,
  plan: LinkImagePlan,
  config: GenerationConfig,
  language: LinkImageLanguage = 'zh',
  title?: string,
  authorTerms: string[] = [],
  variant: 'page' | 'cover' = 'page',
  referenceUsed = config.useReference,
): string {
  const lines = drawableImageLines(stripAuthorLines(plan.textLines, source.author, authorTerms))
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
  const structureLock = cover ? '' : formatStructureLock(plan.structure)
  const hasStructure = Boolean(structureLock)
  return [
    english
      ? `竖版英文图文笔记${cover ? '封面' : '内容页'}，尺寸 ${config.size}，主题：${topic}。`
      : `竖版中文图文笔记${cover ? '封面' : '内容页'}，尺寸 ${config.size}，主题：${topic}。`,
    config.styleNote.trim() ? `画风：${config.styleNote.trim()}。` : '画风：干净的手绘插画，柔和配色，纸张质感。',
    `画面：${plan.illustration ? plan.illustration.replace(/[。.]$/, '') : '根据下方文字内容绘制相关场景'}。`,
    cover
      ? '封面要求：保留原封面的 3-6 个核心主体，但必须重新组织画面——更换构图、镜头视角、场景背景、配色和装饰元素；主体 3-6 个，排布有层次，不要只画一个，也不能复刻原封面的版式或分镜。'
      : '',
    structureLock,
    `画面上必须出现的文字共 ${lines.length} 行，逐行如下，每一行都必须出现且与给定内容完全一致：`,
    quoted || '（本页无文字，只绘制插画）',
    `文字规则：`,
    english ? '- 全部使用英文，字形清晰完整。' : '- 全部使用简体中文，字形清晰完整。',
    cover
      ? `- 上面列出的 ${lines.length} 行文字必须全部画出，一行都不能少；按从上到下排成 ${lines.length} 行：第 1 行主标题最大，第 2 行副标题/系列次之，其余行（条数/期数）最小；单行过长时缩小字号，不要换行挤掉后面的行。`
      : hasStructure
        ? `- 上面列出的 ${lines.length} 行文字必须全部画出，一行都不能少；严格按版式结构锁指定的分格和文字位置排布，不要移动文字区、不要改变阅读顺序。`
        : `- 上面列出的 ${lines.length} 行文字必须全部画出，一行都不能少；按给定顺序从上到下各占一行，第一行字号稍大，其余各行字号一致；单行过长时缩小字号，不要换行或合并。`,
    '- 每一行必须逐字匹配，不要增加、删除、替换任何字，不要改写或缩写，不要把相邻两行合并成一行。',
    '- 字体与配色要和插画风格统一：优先使用有设计感的手写体、圆体或柔和宋体标题字，不要生硬的默认纯黑粗黑体。',
    '- 文字颜色从画面配色里取深棕、墨绿、深蓝或炭灰等协调深色，副标题和角标用同色系较浅色；避免纯黑，保持足够对比度，可加轻微描边、底纹或小色块让文字融进画面，不要厚重投影。',
    cover
      ? '- 画面里只允许出现上面列出的文字和指定署名，禁止额外页眉、页脚、顶部栏目条、集数条、话题标签（#）、边框文字或装饰小字。'
      : '- 画面里只允许出现上面列出的文字和指定署名，禁止额外标签、图示小字或装饰文字。',
    cover
      ? '- 插画内不要写任何字：瓶身/包装/屏幕/报纸/招牌/图示标注/编号/漂浮数字都用图形、颜色或图标表达，只有上面列出的标题行和署名可以有文字。'
      : '',
    '负面约束：不要出现引号、水印、logo、二维码、账号名、标签、图示标注、额外说明文字。',
    bannedLine,
    signatureLine,
    referenceUsed
      ? cover
        ? '参考图只用于识别主体/角色外观和主题信息；必须重新设计构图、镜头、场景、背景、配色和装饰，不能照抄参考图的版式、分镜或背景，不能画成原图的换色版；参考图上原有的文字、标签、标注、栏目条、署名和水印一律忽略，只画上面指定的文字行。'
        : '参考图只用于识别主体外观、每格主体分配和版式骨架；必须严格保持版式结构锁里的分格数量、分割方式、文字区和阅读顺序，只在每格内部重绘背景、配色、道具、装饰、材质和角色表情；不能改变结构，也不能画成原图的换色版；参考图上的文字、标签、栏目条、署名和水印一律忽略，只画上面指定的文字行。'
      : '',
    referenceUsed
      ? '重要：参考图上可能带有页眉、顶部栏目条、集数条、话题标签（以 # 开头）或其他多余文字，这些都必须删除，绝不能保留到新图里；新图里只能出现上面列出的文字行和指定署名。'
      : '',
    cover
      ? `构图变化方向：${coverVariationHint(plan.index)}；画面必须与参考图明显不同，禁止描摹或简单换色。`
      : `表面变化方向：${surfaceVariationHint(plan.index)}；保持结构锁和文字位置不变，只重绘画面细节。`,
    cover
      ? '版式：顶部标题区、中部插画区、右下角署名；留足安全边距，文字与插画分区，不要遮挡主体。'
      : hasStructure
        ? '版式：严格按版式结构锁执行，文字区和插画区不要互相侵占。'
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
    return { dataUrl, prompt, seed }
  }
  throw new AppError({ kind: 'network', message: '图片模型没有返回图片' })
}
