import {
  BEAT_PURPOSES,
  type BeatPurpose,
  type ContentBrief,
  MAX_NOTE_CAPTION,
  MAX_NOTE_TAGS,
  MAX_NOTE_TITLE,
  MAX_PAGES,
  MAX_SCRIPT_SOURCE,
  MIN_PAGES,
  type PagePlanItem,
  type StoryBeat,
  type StoryboardPage,
  type StoryboardPanel,
} from '@/lib/comic'
import {
  chunkPagePlan,
  emptyStoryboardPanel,
  mergeStoryboardChunks,
  missingStoryboardPanels,
} from '@/lib/comicStoryboard'
import { AppError } from '@/lib/errors'
import type { OpenAIEndpoint } from '@/lib/openai'
import { chatJson } from '@/lib/openai/json.ts'

export type ScriptStepKey = 'brief' | 'beats' | 'pagePlan' | 'storyboard'

export interface ScriptContext {
  endpoint: OpenAIEndpoint
  model: string
  signal?: AbortSignal
}

const SYSTEM_PROMPT = `你是小红书情感漫画策划，擅长把长文拆成短标题和可画的画面。
只输出 JSON，不要输出 Markdown 代码块、解释或前后缀；不要写思考过程。
所有字段用中文；标题短，画面具体；不要在画面里写对白、文字或水印。`

function sourceBlock(source: string): string {
  const text = source.trim()
  if (!text) {
    throw new AppError({ kind: 'validation', message: '请先粘贴长文' })
  }
  if (text.length > MAX_SCRIPT_SOURCE) {
    throw new AppError({
      kind: 'validation',
      message: `长文超过 ${MAX_SCRIPT_SOURCE} 字，请先精简到 2 万字以内`,
    })
  }
  return `长文：\n"""\n${text}\n"""`
}

function extractJson(raw: string): unknown {
  const text = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim()

  const candidates = [text]
  const objectStart = text.indexOf('{')
  const objectEnd = text.lastIndexOf('}')
  if (objectStart !== -1 && objectEnd > objectStart) {
    candidates.push(text.slice(objectStart, objectEnd + 1))
  }
  const arrayStart = text.indexOf('[')
  const arrayEnd = text.lastIndexOf(']')
  if (arrayStart !== -1 && arrayEnd > arrayStart) {
    candidates.push(text.slice(arrayStart, arrayEnd + 1))
  }

  for (const candidate of candidates) {
    try {
      return JSON.parse(candidate) as unknown
    } catch {
      // 继续尝试下一个候选片段
    }
  }

  throw new AppError({
    kind: 'validation',
    message: '模型没有返回可解析的 JSON',
    detail: raw.slice(0, 800),
  })
}

function asRecord(value: unknown, label: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new AppError({ kind: 'validation', message: `模型返回的 ${label} 不是对象` })
  }
  return value as Record<string, unknown>
}

function asArray(value: unknown, label: string): unknown[] {
  if (!Array.isArray(value)) {
    throw new AppError({ kind: 'validation', message: `模型返回的 ${label} 不是数组` })
  }
  return value
}

function asString(value: unknown, label: string, maxLength: number): string {
  if (typeof value !== 'string' || !value.trim()) {
    throw new AppError({ kind: 'validation', message: `模型返回缺少 ${label}` })
  }
  return value.trim().slice(0, maxLength)
}

function asOptionalString(value: unknown, maxLength: number): string {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : ''
}

function asStringArray(value: unknown, label: string, maxItems: number): string[] {
  if (!Array.isArray(value)) {
    throw new AppError({ kind: 'validation', message: `模型返回的 ${label} 不是数组` })
  }
  return value
    .filter((item): item is string => typeof item === 'string')
    .map((item) => item.trim())
    .filter(Boolean)
    .slice(0, maxItems)
}

function normalizeId(value: unknown, fallback: string, used: Set<string>): string {
  const base = typeof value === 'string' && value.trim() ? value.trim().slice(0, 40) : fallback
  let id = base
  let suffix = 2
  while (used.has(id)) {
    id = `${base}-${suffix}`
    suffix += 1
  }
  used.add(id)
  return id
}

function readPurpose(value: unknown): BeatPurpose {
  return BEAT_PURPOSES.find((purpose) => purpose.value === value)?.value ?? 'example'
}

interface RequestJsonOptions {
  maxMaxTokens?: number
  extra?: Record<string, unknown>
  /** 校验解析结果；抛错会触发 chatJson 的关思考重试。 */
  validate?: (data: Record<string, unknown>) => void
  retryPrompt?: string
}

async function requestJson(
  ctx: ScriptContext,
  userPrompt: string,
  maxTokens: number,
  label: string,
  options: RequestJsonOptions = {},
): Promise<Record<string, unknown>> {
  if (!ctx.model.trim()) {
    throw new AppError({ kind: 'validation', message: '请先在 .env 配置 VITE_TEXT_MODEL' })
  }

  const result = await chatJson(
    ctx.endpoint,
    {
      model: ctx.model,
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: userPrompt },
      ],
      temperature: 0.4,
      // 非流式要等整段 JSON 生成完才返回响应头，长脚本会撞上 30 秒连接超时。
      stream: true,
      // 结构化 JSON 默认低推理；chatJson 重试时会自动切到 thinking disabled。
      extra: { reasoning_effort: 'low', ...options.extra },
    },
    {
      baseMaxTokens: Math.max(1200, maxTokens),
      maxMaxTokens: options.maxMaxTokens ?? 8000,
      signal: ctx.signal,
      logLabel: label,
      connectTimeoutMs: 60_000,
      idleTimeoutMs: 180_000,
      retryPrompt: options.retryPrompt,
      parse: (raw) => {
        const data = asRecord(extractJson(raw), label)
        options.validate?.(data)
        return data
      },
    },
  )
  return result.data
}

/** L1：内容简报。 */
export async function generateBrief(ctx: ScriptContext, source: string): Promise<ContentBrief> {
  const prompt = `读下面的长文，提取内容简报。
输出 JSON：
{
  "claim": "一句话核心观点，不超过 30 字",
  "audience": "目标读者，一句话",
  "emotion": "读者看完的主要情绪，一句话",
  "action": "希望读者做的一件事，一句话",
  "keywords": ["3-5 个关键词"]
}

${sourceBlock(source)}`

  const json = await requestJson(ctx, prompt, 900, '内容简报')
  return {
    claim: asString(json.claim, 'claim', 80),
    audience: asString(json.audience, 'audience', 100),
    emotion: asString(json.emotion, 'emotion', 60),
    action: asString(json.action, 'action', 100),
    keywords: asStringArray(json.keywords, 'keywords', 6),
  }
}

/** L2：情绪曲线 / 转折。 */
export async function generateBeats(ctx: ScriptContext, source: string, brief: ContentBrief): Promise<StoryBeat[]> {
  const prompt = `基于内容简报和长文，拆出 5-8 个情绪转折。
输出 JSON：
{
  "beats": [
    {
      "id": "b1",
      "purpose": "hook",
      "summary": "这个转折讲什么，不超过 40 字",
      "emotion": "情绪，不超过 10 字"
    }
  ]
}
要求：
- purpose 只能是 hook / reframe / example / method / boundary / cta；
- 第一个是 hook，最后一个是 cta；
- 每个转折只讲一件事；id 从 b1 开始连续编号。

内容简报：
${JSON.stringify(brief, null, 2)}

${sourceBlock(source)}`

  const json = await requestJson(ctx, prompt, 1600, '情绪曲线')
  const used = new Set<string>()
  const beats = asArray(json.beats, 'beats')
    .slice(0, MAX_PAGES)
    .map((item, index) => {
      const record = asRecord(item, `beats[${index}]`)
      return {
        id: normalizeId(record.id, `b${index + 1}`, used),
        purpose: readPurpose(record.purpose),
        summary: asString(record.summary, 'summary', 120),
        emotion: asString(record.emotion, 'emotion', 40),
      }
    })

  if (beats.length < 2) {
    throw new AppError({ kind: 'validation', message: '模型返回的转折少于 2 个，请重新生成' })
  }
  return beats
}

/** L3：页面规划。页数由模型按内容决定，限制在 3-12 页。 */
export async function generatePagePlan(ctx: ScriptContext, beats: StoryBeat[]): Promise<PagePlanItem[]> {
  if (beats.length === 0) {
    throw new AppError({ kind: 'validation', message: '先生成情绪曲线' })
  }

  const prompt = `把情绪转折映射成页面。页数由内容决定，${MIN_PAGES}-${MAX_PAGES} 页；不要为了凑页数，也不要把多个转折硬塞进一页。
输出 JSON：
{
  "pages": [
    {
      "id": "p1",
      "beatIds": ["b1"],
      "title": "页面主题，不超过 16 字",
      "goal": "这一页要完成什么，不超过 30 字"
    }
  ]
}
要求：
- id 从 p1 开始连续编号；
- beatIds 必须来自给定的 beats；
- 不要遗漏 beats；
- 页数由你根据转折数量和内容密度决定，最少 ${MIN_PAGES} 页，最多 ${MAX_PAGES} 页。

情绪曲线：
${JSON.stringify(beats, null, 2)}`

  const json = await requestJson(ctx, prompt, 1800, '页面规划')
  const used = new Set<string>()
  const beatIds = new Set(beats.map((beat) => beat.id))
  const fallbackBeatId = beats[0]?.id ?? ''

  const pages = asArray(json.pages, 'pages')
    .slice(0, MAX_PAGES)
    .map((item, index) => {
      const record = asRecord(item, `pages[${index}]`)
      const mapped = asStringArray(record.beatIds, 'beatIds', MAX_PAGES).filter((id) => beatIds.has(id))
      return {
        id: normalizeId(record.id, `p${index + 1}`, used),
        beatIds: mapped.length > 0 ? mapped : [fallbackBeatId],
        title: asString(record.title, 'title', 80),
        goal: asString(record.goal, 'goal', 120),
      }
    })

  if (pages.length === 0) {
    throw new AppError({ kind: 'validation', message: '模型没有返回页面，请重新生成' })
  }
  if (pages.length < MIN_PAGES) {
    throw new AppError({
      kind: 'validation',
      message: `模型只返回了 ${pages.length} 页，至少需要 ${MIN_PAGES} 页，请重新生成`,
    })
  }
  return pages
}

/** L4：每页固定 2 格分镜；缺失的格用空值补齐，方便用户手改。 */
export async function generateStoryboard(
  ctx: ScriptContext,
  source: string,
  beats: StoryBeat[],
  pagePlan: PagePlanItem[],
  castNames: string[] = [],
): Promise<StoryboardPage[]> {
  if (pagePlan.length === 0) {
    throw new AppError({ kind: 'validation', message: '先生成页面规划' })
  }

  const castLine =
    castNames.length > 0 ? `- 本项目的角色：${castNames.join('、')}。scene 里用角色名指代，不要只写“主角”。` : ''
  const chunks = chunkPagePlan(pagePlan, 3)
  const results: StoryboardPage[][] = []
  let cursor = 0

  for (const [index, chunk] of chunks.entries()) {
    const startPage = cursor + 1
    cursor += chunk.length
    const endPage = cursor
    const prompt = `为第 ${startPage}-${endPage} 页写 2 格分镜，只写这 ${chunk.length} 页，不要写其他页。标题会后期叠加在图上，所以画面里不要出现任何文字。
输出 JSON：
{
  "pages": [
    {
      "pageId": "p1",
      "panels": [
        {
          "headline": "图上标题，不超过 12 字，可用 [[ ]] 标橙色强调",
          "action": "这一格的身体动作：重心、手、道具怎么互动；要能看出在做什么",
          "expression": "这一格的脸部表情：眼睛、眉毛、嘴；要具体",
          "scene": "环境和情境：在哪里、周围有什么；不要写文字/对话气泡/水印",
          "shot": "景别和机位，例如 3/4 侧中景、低机位全身",
          "composition": "构图和留白，例如 主体偏左、顶部留 30% 标题区",
          "props": "本格关键道具"
        },
        {
          "headline": "第二格标题",
          "action": "第二格动作",
          "expression": "第二格表情",
          "scene": "第二格环境",
          "shot": "第二格景别",
          "composition": "第二格构图",
          "props": "第二格道具"
        }
      ]
    }
  ]
}
要求：
- 每页固定 2 格；
- pageId 必须来自本次页面规划；
- headline 是短句，不要解释；
- action 和 expression 必须能回应 headline 的文案含义，不要写“站着”“看着镜头”这类通用动作；
- 动作要有明确重心和手部参与，手不要缩在袖子里；用 3/4 侧或动作中段，避免对称站桩；
- 每个字段尽量短：action ≤80 字，expression ≤60 字，scene ≤120 字，shot ≤40 字，composition ≤80 字，props ≤40 字；
- scene 只写环境，不写对白；
${castLine}

本次页面规划（只写这些页）：
${JSON.stringify(chunk, null, 2)}

情绪曲线：
${JSON.stringify(beats, null, 2)}

${sourceBlock(source)}`

    const json = await requestJson(ctx, prompt, 3200, `分镜 ${index + 1}/${chunks.length}`, {
      maxMaxTokens: 8000,
      retryPrompt: '只输出完整 JSON；每页两格，headline/action/expression/scene 都不能为空，不要省略任何页。',
      validate: (data) => {
        const missing = missingStoryboardPanels(data.pages, chunk)
        if (missing.length > 0) {
          throw new AppError({
            kind: 'validation',
            message: `分镜第 ${startPage}-${endPage} 页不完整：${missing.join('、')}`,
            detail: '每格必须有标题、动作、表情和场景；已自动重试，仍不完整时请手动补全。',
          })
        }
      },
    })
    const rawPages = asArray(json.pages, 'pages')
    const byPageId = new Map<string, Record<string, unknown>>()

    rawPages.forEach((item, pageIndex) => {
      const record = asRecord(item, `pages[${pageIndex}]`)
      if (typeof record.pageId === 'string' && record.pageId.trim()) {
        byPageId.set(record.pageId.trim(), record)
      }
    })

    results.push(
      chunk.map((page, pageIndex) => {
        const record =
          byPageId.get(page.id) ?? (rawPages[pageIndex] ? asRecord(rawPages[pageIndex], `pages[${pageIndex}]`) : {})
        const rawPanels = Array.isArray(record.panels) ? record.panels : []
        const panels = [0, 1].map((panelIndex) => {
          const rawPanel = rawPanels[panelIndex]
          if (!rawPanel) return emptyStoryboardPanel()
          const panel = asRecord(rawPanel, `panels[${panelIndex}]`)
          return {
            headline: asOptionalString(panel.headline, 80),
            action: asOptionalString(panel.action, 300),
            expression: asOptionalString(panel.expression, 200),
            scene: asOptionalString(panel.scene, 500),
            shot: asOptionalString(panel.shot, 200),
            composition: asOptionalString(panel.composition, 300),
            props: asOptionalString(panel.props, 200),
          }
        })
        return { pageId: page.id, panels: panels as [StoryboardPanel, StoryboardPanel] }
      }),
    )
  }

  return mergeStoryboardChunks(results, pagePlan)
}

export interface PublishMetaInput {
  source: string
  note?: { title?: string; desc?: string; tags?: string[] } | null
  brief: ContentBrief | null
  beats: StoryBeat[]
  storyboard: StoryboardPage[]
  tone?: string
}

export interface GeneratedPublishMeta {
  title: string
  caption: string
  tags: string[]
}

function cleanTag(value: string): string {
  return value.trim().replace(/^#+/, '').replace(/\s+/g, '').slice(0, 24)
}

/** 从长文/简报/分镜生成小红书发布标题、正文和标签。 */
export async function generatePublishMeta(ctx: ScriptContext, input: PublishMetaInput): Promise<GeneratedPublishMeta> {
  const headlines = input.storyboard
    .flatMap((page) => page.panels.map((panel) => panel.headline.trim()).filter(Boolean))
    .join('\n')
  const noteLine = input.note
    ? `笔记原标题：${input.note.title || '无'}\n笔记原正文：${input.note.desc || '无'}\n笔记原标签：${(input.note.tags ?? []).join('、') || '无'}`
    : '没有笔记元数据，按长文和分镜写。'

  const prompt = `你是小红书内容编辑。根据长文、简报和分镜标题，写一条可以直接发布的笔记元数据。
输出 JSON：
{
  "title": "笔记标题，不超过 ${MAX_NOTE_TITLE} 字，有钩子，不要 Markdown",
  "caption": "笔记正文，不超过 ${MAX_NOTE_CAPTION} 字，保留原文事实和情绪，分段，可以用 emoji；不要编造原文没有的信息",
  "tags": ["5-10 个标签，不带 #，混合宽泛和精准标签"]
}
要求：
- 标题和正文必须和分镜标题讲的是同一件事；
- 正文不要写“点击链接”“关注我”等平台外导流；
- 语气：${input.tone || '保留原笔记的摆烂/丧萌感'}；
- 只输出 JSON，不要解释。

${noteLine}

内容简报：
${JSON.stringify(input.brief, null, 2)}

情绪曲线：
${JSON.stringify(input.beats, null, 2)}

分镜标题：
${headlines || '无'}

长文：
"""
${input.source.slice(0, 12000)}
"""`

  const json = await requestJson(ctx, prompt, 2200, '发布文案')
  const rawTags = Array.isArray(json.tags) ? asStringArray(json.tags, 'tags', MAX_NOTE_TAGS * 2) : []
  const tags = [...new Set([...rawTags, ...(input.note?.tags ?? [])].map(cleanTag).filter(Boolean))].slice(
    0,
    MAX_NOTE_TAGS,
  )
  const title =
    asOptionalString(json.title, MAX_NOTE_TITLE).slice(0, MAX_NOTE_TITLE) ||
    (input.note?.title ?? '').trim().slice(0, MAX_NOTE_TITLE)
  const caption =
    asOptionalString(json.caption, MAX_NOTE_CAPTION).slice(0, MAX_NOTE_CAPTION) ||
    (input.note?.desc ?? '').trim().slice(0, MAX_NOTE_CAPTION)

  if (!title) {
    throw new AppError({ kind: 'validation', message: '发布标题为空，请手动填写或重新生成' })
  }
  if (!caption) {
    throw new AppError({ kind: 'validation', message: '发布正文为空，请手动填写或重新生成' })
  }
  return { title, caption, tags }
}
