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
import { buildLinkImagePrompt, surfaceVariationHint } from './image-prompt.ts'
import { parsePageContent, quoteCardPanelCount } from './page-structure.ts'
import { type LinkPromptOverrides, type OptimizedLinkPrompt, parseOptimizedLinkPrompt } from './policy-retry.ts'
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
    { "role": "badge", "text": "原封面的期数" }
  ],
  "coverVisual": "重新设计的封面画面方案",
  "hook": "加粗标题文字",
  "caption": ["要点一", "要点二"],
  "cta": "可选短收尾",
  "tags": ["3-5 个发布标签"]
}
规则：
- titles 每条不超过 20 个汉字，是小红书发布标题，必须落在「真实素材」里的一条事实上：可以原样引用，也可以围绕该事实提问；不许引入素材没有的数字、人物、结论。
- 三条标题必须围绕同一个核心事实或主张，只换说法、语气或切入点；不要分别写三条互不相关的事实，否则选中任意一条都会和正文、封面脱节。素材不足时直接用该事实原句，不要硬凑清单或编造数字。
- titles 里的数字只能来自素材或正文编号统计出的条数；没给就不要写「N个/N条/第N条」。
- coverLines 是真正画进封面的行，2-4 行，每行不超过 24 字，顺序就是从上到下的版式顺序；role=title 的主标题行不超过 20 字并与候选标题保持同一主张。
- coverLines 里 title 只放与候选标题同一主张的主标题，**不要写「N条」**；badge 只写期数（第X集/第X期）。封面任何一行都不要出现「本期 N 条」「共N条」或任何条数徽标，条数不会被补写。
- 原封面已有的系列名、期数、副标题按原封面结构保留，只允许重写 role 为 title 的那一行；不许删掉原封面上的有效信息。
- 系列名只写一行，不要中英文各写一遍；英文副标放 subtitle。
- coverVisual 是封面插画的新画面方案，不是原封面复述：保留原封面的 3-6 个核心主体（角色或物品），但必须重新设计构图、镜头、场景、背景、配色和装饰元素，不能沿用原封面的分镜、版式或背景；要明确写出新的画面安排，必须给出且不能为空，不要只写一个主体；主体和场景安排在标题区下方和画面中下部，顶部留出干净标题区，不要让任何人物、头发或道具遮挡/进入标题文字区域；不要写文字。
- hook 是加粗标题的文字，不超过 16 字，一句核心结论或问题；只写文字，不要自己加 **。
- caption 是 2-3 条短要点，每条不超过 18 字；只写文字，不要加 -、编号或任何 Markdown 符号，也不要把几条合并成一段。
- 交付会把发布正文排成「**加粗标题** + 要点列表 + 可选收尾 + 话题标签」的 Markdown。整段正文连同所有 Markdown 符号、空格、换行和话题标签合计不超过 100 字；优先保证 1 条标题 + 2 条要点 + 3-5 个标签能放下。
- caption 禁用 AI 腔和作文模板：「总的来说」「值得一提的是」「不难发现」「由此可见」「说到底」「首先/其次/最后」「不仅…而且…」；不写排比句、对称金句、空泛拔高、连续反问，也不写「评论区告诉我」「点赞收藏关注」式口号。口语短句，每条只讲一个具体事实。
- cta 是一句可选的自然收尾，不超过 10 字；没有就留空字符串，不喊口号。
- tags 共 3-5 个，按固定顺序输出：第 1 个是系列词（形如「50个反常识冷知识」，不带 #），第 2 个是泛词，其余是长尾或场景词；不要重复、不要品牌名、不要蹭无关热词。
- titles、coverLines、hook、caption、cta 中绝对不能出现 # 或 ＃ 话题标签，标签只能放在 tags 字段；标题和封面行只保留正文标题文字，不要把话题拼在标题末尾。
- 不编造原文没有的事实、数字或结论；不要出现作者名、账号名、平台名。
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
  /** 从正文编号统计出的条数，仅用于校准候选标题里的数字；不写进封面文案 */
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
      retryPrompt:
        '上次输出不完整或发布正文超过 100 字。请重新输出完整 JSON：hook 是不超过 16 字的标题文字，caption 是 2-3 条不超过 18 字的短要点，cta 可留空，tags 3-5 个；最终 Markdown 正文含话题不超过 100 字。只输出 JSON。',
      signal: input.signal,
      onProgress: input.onProgress,
      connectTimeoutMs: 120_000,
      idleTimeoutMs: 180_000,
      logLabel: '链接拆解·封面建议',
    },
  )
  return result.data
}

const OPTIMIZE_IMAGE_PROMPT_SYSTEM = `你是小红书图文生图提示词的安全改写助手。
输入是当前生图模板中可能触发上游图片内容审核的字段。请在不改变原意、主体、构图、画风和语言的前提下，把措辞改成中性、客观、非血腥、非暴露、非惊悚、非医疗暗示的表达。
硬性规则：
- 只改写提供的内容字段，字段名和 JSON 结构见用户消息；不要输出解释。
- 保持输入语言，不要翻译成别的语言。
- 不新增事实、人物、数字、品牌、平台名或作者名，不写 # 或 ＃ 话题标签。
- 不要重写或输出图上必须出现的文字行；这些文字只用于理解题材，生成时仍会由程序逐字保留。
- 按输入给出的分格数量和顺序分别改写每格画面描述，不要增删分格或改变顺序。
- 如果内容本身明确违规、无法在不改变事实的前提下安全改写，就把对应字段清空。
- 只输出 JSON，不要 Markdown 代码块或解释。`

/** 让文本模型改写可能触发图片内容审核的主题、画面和画风描述。 */
export async function optimizeLinkImagePrompt(input: {
  planRole: LinkImagePlan['role']
  sourceTitle?: string
  topic: string
  illustration: string
  styleNote: string
  /** 卡片每格当前画面描述；position 用于提示词标签，输出按同顺序数组 */
  panels?: Array<{ position?: string; illustration: string }>
  textLines: string[]
  signal?: AbortSignal
}): Promise<OptimizedLinkPrompt> {
  if (!ENDPOINTS.text.baseUrl || !ENDPOINTS.text.model) {
    throw new AppError({ kind: 'validation', message: '未配置文本模型，无法 AI 优化提示词' })
  }
  const panelSpecs = input.panels ?? []
  const panels = panelSpecs.map((panel) => panel.illustration.trim()).filter(Boolean)
  const hasPanels = panels.length > 0
  const outputShape = hasPanels
    ? `{"topic":"...","illustration":"...","styleNote":"...","panelIllustrations":[${panelSpecs
        .map((_, index) => `"第 ${index + 1} 格画面描述"`)
        .join(',')}]}`
    : '{"topic":"...","illustration":"...","styleNote":"..."}'
  const content: ChatContentPart[] = [
    {
      type: 'text',
      text: [
        `图片类型：${input.planRole === 'cover' ? '封面' : '内容卡片'}`,
        '语言：简体中文',
        `原标题：${input.sourceTitle?.trim() || '无'}`,
        `当前主题：${input.topic.trim() || '无'}`,
        `当前画面描述：${input.illustration.trim() || '无'}`,
        `当前画风说明：${input.styleNote.trim() || '无'}`,
        ...(hasPanels
          ? [
              '当前分格画面（请按相同顺序输出 panelIllustrations）：',
              ...panelSpecs.map(
                (panel, index) => `- ${panel.position?.trim() || `第 ${index + 1} 格`}：${panel.illustration.trim()}`,
              ),
            ]
          : []),
        `请输出 JSON 结构：${outputShape}`,
        '图上必须出现的文字（只用于理解题材，不要改写也不要回显）：',
        input.textLines.length > 0
          ? input.textLines
              .filter((line) => line.trim())
              .slice(0, 20)
              .map((line) => `- ${line}`)
              .join('\n')
          : '无',
      ].join('\n'),
    },
  ]
  const result = await chatJson(
    { baseUrl: ENDPOINTS.text.baseUrl },
    {
      model: ENDPOINTS.text.model,
      messages: [
        { role: 'system', content: OPTIMIZE_IMAGE_PROMPT_SYSTEM },
        { role: 'user', content },
      ],
      temperature: 0.3,
      maxTokens: hasPanels ? 2_000 : 1_200,
    },
    {
      baseMaxTokens: hasPanels ? 2_000 : 1_200,
      maxMaxTokens: hasPanels ? 4_000 : 2_400,
      parse: parseOptimizedLinkPrompt,
      signal: input.signal,
      connectTimeoutMs: 60_000,
      idleTimeoutMs: 120_000,
      logLabel: '链接拆解·AI 优化提示词',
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
    { baseUrl: ENDPOINTS.image.baseUrl, apiKey: '' },
    {
      model: ENDPOINTS.image.model,
      prompt,
      n: 1,
      size: XHS_PUBLISH_SPEC.requestSize,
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
    const panelCount = quoteCardPanelCount(input.plan.structure)
    const finalDataUrl = panelCount
      ? await applyQuoteCardFrame(dataUrl, panelCount)
      : await fitImageDataUrlToSize(dataUrl, XHS_PUBLISH_SPEC.outputWidth, XHS_PUBLISH_SPEC.outputHeight)
    return { dataUrl: finalDataUrl, prompt, seed }
  }
  throw new AppError({ kind: 'network', message: '图片模型没有返回图片' })
}
