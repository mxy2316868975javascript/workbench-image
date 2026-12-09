import {
  BEAT_PURPOSES,
  type BeatPurpose,
  type ComicDistribution,
  type ContentBrief,
  type ContentBriefDistribution,
  type ContentLanguage,
  MAX_NOTE_TAGS,
  MAX_PAGES,
  MAX_SCRIPT_SOURCE,
  MIN_PAGES,
  type PagePlanItem,
  publishLimits,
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
import { applyPerformanceFix, type StoryboardIssue, type StoryboardIssueField, summarizeScan } from './storyboardQa'

export type ScriptStepKey = 'brief' | 'beats' | 'pagePlan' | 'storyboard'

export interface ScriptContext {
  endpoint: OpenAIEndpoint
  model: string
  signal?: AbortSignal
  /** 生成内容语言；默认中文。 */
  language?: ContentLanguage
}

const SYSTEM_PROMPT_ZH = `你是小红书情感漫画策划，擅长把长文拆成短标题和可画的画面。
只输出 JSON，不要输出 Markdown 代码块、解释或前后缀；不要写思考过程。
所有字段用中文；标题短，画面具体；不要在画面里写对白、文字或水印。`

const SYSTEM_PROMPT_EN = `You are a Xiaohongshu-style emotional comic planner. Turn long-form copy into short headlines and drawable panels.
Output JSON only. Never output Markdown fences, explanations, prefixes, or thinking.
Write every field in English. Keep headlines short, scenes concrete, and never put dialogue, text, or watermarks inside the artwork.`

function systemPrompt(ctx: ScriptContext): string {
  return ctx.language === 'en' ? SYSTEM_PROMPT_EN : SYSTEM_PROMPT_ZH
}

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
  temperature?: number
  extra?: Record<string, unknown>
  /** 校验解析结果；抛错会触发 chatJson 的关思考重试。 */
  validate?: (data: Record<string, unknown>) => void
  retryPrompt?: string
  /** 覆盖默认 system prompt；生成内容按语言传入。 */
  system?: string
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
        { role: 'system', content: options.system ?? SYSTEM_PROMPT_ZH },
        { role: 'user', content: userPrompt },
      ],
      temperature: options.temperature ?? 0.4,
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

/** 把模型返回的 pages 映射到本次页面规划；缺页/缺格补空，pageId 以规划为准。 */
function parseStoryboardPages(rawPages: unknown, chunk: PagePlanItem[]): StoryboardPage[] {
  const pages = asArray(rawPages, 'pages')
  const byPageId = new Map<string, Record<string, unknown>>()

  pages.forEach((item, pageIndex) => {
    const record = asRecord(item, `pages[${pageIndex}]`)
    if (typeof record.pageId === 'string' && record.pageId.trim()) {
      byPageId.set(record.pageId.trim(), record)
    }
  })

  return chunk.map((page, pageIndex) => {
    const record = byPageId.get(page.id) ?? (pages[pageIndex] ? asRecord(pages[pageIndex], `pages[${pageIndex}]`) : {})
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
  })
}

function distributionBlock(distribution: ComicDistribution | undefined, language: ContentLanguage): string {
  if (!distribution) return ''
  const lines =
    language === 'en'
      ? [
          distribution.persona.trim() ? `Account positioning: ${distribution.persona.trim()}` : '',
          distribution.audience.trim() ? `Target audience: ${distribution.audience.trim()}` : '',
          distribution.searchTerms.length > 0 ? `Target search terms: ${distribution.searchTerms.join(', ')}` : '',
          distribution.interactionPrompt.trim() ? `Interaction question: ${distribution.interactionPrompt.trim()}` : '',
        ].filter(Boolean)
      : [
          distribution.persona.trim() ? `账号定位：${distribution.persona.trim()}` : '',
          distribution.audience.trim() ? `目标人群：${distribution.audience.trim()}` : '',
          distribution.searchTerms.length > 0 ? `目标搜索词：${distribution.searchTerms.join('、')}` : '',
          distribution.interactionPrompt.trim() ? `互动问题：${distribution.interactionPrompt.trim()}` : '',
        ].filter(Boolean)
  if (lines.length === 0) return ''
  return language === 'en' ? `\nDistribution settings:\n${lines.join('\n')}\n` : `\n分发设置：\n${lines.join('\n')}\n`
}

function asOptionalStringArray(value: unknown, maxItems: number): string[] {
  return Array.isArray(value)
    ? value
        .filter((item): item is string => typeof item === 'string')
        .map((item) => item.trim())
        .filter(Boolean)
        .slice(0, maxItems)
    : []
}

function readBriefDistribution(raw: unknown): ContentBriefDistribution | undefined {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return undefined
  const record = raw as Record<string, unknown>
  return {
    audienceKeywords: asOptionalStringArray(record.audienceKeywords, 4),
    sceneKeywords: asOptionalStringArray(record.sceneKeywords, 4),
    categoryKeywords: asOptionalStringArray(record.categoryKeywords, 3),
    tension: typeof record.tension === 'string' ? record.tension.trim().slice(0, 120) : '',
    interactionQuestion:
      typeof record.interactionQuestion === 'string' ? record.interactionQuestion.trim().slice(0, 120) : '',
  }
}

/** L1：内容简报。 */
export async function generateBrief(
  ctx: ScriptContext,
  source: string,
  distribution?: ComicDistribution,
): Promise<ContentBrief> {
  const prompt =
    ctx.language === 'en'
      ? `Read the long text below and extract a content brief.
Output JSON:
{
  "claim": "one-sentence core claim, max 30 words",
  "audience": "target reader, one sentence",
  "emotion": "main emotion the reader feels, one sentence",
  "action": "one thing you want the reader to do, one sentence",
  "keywords": ["3-5 keywords"],
  "distribution": {
    "audienceKeywords": ["2-3 audience labels, e.g. office workers, grad students"],
    "sceneKeywords": ["2-3 concrete scenes, e.g. Monday commute, before payday, late-night overtime"],
    "categoryKeywords": ["1-2 category labels, e.g. emotional comic, comfort comic"],
    "tension": "the counter-intuitive or debatable point of this piece, one sentence",
    "interactionQuestion": "one concrete question to ask readers at the end"
  }
}
${distributionBlock(distribution, ctx.language ?? 'zh')}
${sourceBlock(source)}`
      : `读下面的长文，提取内容简报。
输出 JSON：
{
  "claim": "一句话核心观点，不超过 30 字",
  "audience": "目标读者，一句话",
  "emotion": "读者看完的主要情绪，一句话",
  "action": "希望读者做的一件事，一句话",
  "keywords": ["3-5 个关键词"],
  "distribution": {
    "audienceKeywords": ["2-3 个人群词，例如：打工人、读研、独居女生"],
    "sceneKeywords": ["2-3 个场景词，例如：周一上班、发薪日前、深夜加班"],
    "categoryKeywords": ["1-2 个品类词，例如：情感漫画、治愈漫画"],
    "tension": "这篇的争议点或反常识点，一句话",
    "interactionQuestion": "结尾可以问读者的一句具体问题"
  }
}
${distributionBlock(distribution, ctx.language ?? 'zh')}
${sourceBlock(source)}`

  const json = await requestJson(ctx, prompt, 1100, '内容简报', { system: systemPrompt(ctx) })
  return {
    claim: asString(json.claim, 'claim', 80),
    audience: asString(json.audience, 'audience', 100),
    emotion: asString(json.emotion, 'emotion', 60),
    action: asString(json.action, 'action', 100),
    keywords: asStringArray(json.keywords, 'keywords', 6),
    distribution: readBriefDistribution(json.distribution),
  }
}

/** L2：情绪曲线 / 转折。 */
export async function generateBeats(ctx: ScriptContext, source: string, brief: ContentBrief): Promise<StoryBeat[]> {
  const prompt =
    ctx.language === 'en'
      ? `Based on the content brief and long text, split it into 5-8 emotional beats.
Output JSON:
{
  "beats": [
    {
      "id": "b1",
      "purpose": "hook",
      "summary": "what this beat says, max 40 words",
      "emotion": "emotion, max 10 words"
    }
  ]
}
Requirements:
- purpose must be one of hook / reframe / example / method / boundary / cta;
- the first beat is hook and the last is cta;
- each beat covers one thing; ids start at b1 and stay sequential.

Content brief:
${JSON.stringify(brief, null, 2)}

${sourceBlock(source)}`
      : `基于内容简报和长文，拆出 5-8 个情绪转折。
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

  const json = await requestJson(ctx, prompt, 1600, '情绪曲线', { system: systemPrompt(ctx) })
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

  const prompt =
    ctx.language === 'en'
      ? `Map the emotional beats to pages. The page count depends on the content, ${MIN_PAGES}-${MAX_PAGES} pages; do not pad pages or force multiple beats into one page.
Output JSON:
{
  "pages": [
    {
      "id": "p1",
      "beatIds": ["b1"],
      "title": "page theme, max 16 words",
      "goal": "what this page achieves, max 30 words"
    }
  ]
}
Requirements:
- ids start at p1 and stay sequential;
- beatIds must come from the given beats;
- cover every beat;
- choose the page count from the number of beats and content density, at least ${MIN_PAGES} and at most ${MAX_PAGES} pages.

Emotional beats:
${JSON.stringify(beats, null, 2)}`
      : `把情绪转折映射成页面。页数由内容决定，${MIN_PAGES}-${MAX_PAGES} 页；不要为了凑页数，也不要把多个转折硬塞进一页。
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

  const json = await requestJson(ctx, prompt, 1800, '页面规划', { system: systemPrompt(ctx) })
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
    castNames.length > 0
      ? ctx.language === 'en'
        ? `- Characters in this project: ${castNames.join(', ')}. Use their names in scene; do not write "the protagonist".`
        : `- 本项目的角色：${castNames.join('、')}。scene 里用角色名指代，不要只写“主角”。`
      : ''
  const chunks = chunkPagePlan(pagePlan, 3)
  const results: StoryboardPage[][] = []
  let cursor = 0

  for (const [index, chunk] of chunks.entries()) {
    const startPage = cursor + 1
    cursor += chunk.length
    const endPage = cursor
    const prompt =
      ctx.language === 'en'
        ? `Write a 2-panel storyboard for pages ${startPage}-${endPage}. Only write these ${chunk.length} pages, no other pages. Headlines are overlaid after rendering, so the artwork must contain no text.
Output JSON:
{
  "pages": [
    {
      "pageId": "p1",
      "panels": [
        {
          "headline": "on-image headline, max 12 words; use [[ ]] for orange emphasis",
          "action": "body action in this panel: center of gravity, hands, props; make it readable",
          "expression": "facial expression: eyes, brows, mouth; be specific",
          "scene": "environment and context: where, what surrounds them; no text, speech bubbles, or watermarks",
          "shot": "shot and camera, e.g. 3/4 medium shot, low-angle full body",
          "composition": "composition and negative space, e.g. subject left, 30% top space for the title",
          "props": "key props in this panel"
        },
        {
          "headline": "second panel headline",
          "action": "second panel action",
          "expression": "second panel expression",
          "scene": "second panel scene",
          "shot": "second panel shot",
          "composition": "second panel composition",
          "props": "second panel props"
        }
      ]
    }
  ]
}
Requirements:
- exactly 2 panels per page;
- pageId must come from this page plan;
- headline is a short phrase, no explanation;
- action and expression must respond to the headline; avoid generic poses like "standing" or "looking at the camera";
- give the pose a clear center of gravity and visible hands; keep hands out of sleeves; use 3/4 angles or mid-action; avoid symmetrical standing;
- keep each field short: action <= 40 words, expression <= 30 words, scene <= 60 words, shot <= 20 words, composition <= 40 words, props <= 20 words;
- scene only describes the environment, no dialogue;
${castLine}

Page plan for this batch (only these pages):
${JSON.stringify(chunk, null, 2)}

Emotional beats:
${JSON.stringify(beats, null, 2)}

${sourceBlock(source)}`
        : `为第 ${startPage}-${endPage} 页写 2 格分镜，只写这 ${chunk.length} 页，不要写其他页。标题会后期叠加在图上，所以画面里不要出现任何文字。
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
      system: systemPrompt(ctx),
      retryPrompt:
        ctx.language === 'en'
          ? 'Output complete JSON only; exactly two panels per page; headline/action/expression/scene must not be empty; do not skip pages.'
          : '只输出完整 JSON；每页两格，headline/action/expression/scene 都不能为空，不要省略任何页。',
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
    results.push(parseStoryboardPages(json.pages, chunk))
  }

  return mergeStoryboardChunks(results, pagePlan)
}

export interface StoryboardScanResult {
  summary: string
  issues: StoryboardIssue[]
}

const SCAN_FIELDS: StoryboardIssueField[] = [
  'headline',
  'scene',
  'action',
  'expression',
  'shot',
  'composition',
  'props',
]

const PERFORMANCE_FIELDS: ReadonlySet<StoryboardIssueField> = new Set([
  'action',
  'expression',
  'shot',
  'composition',
  'props',
])

function planFromStoryboard(storyboard: StoryboardPage[]): PagePlanItem[] {
  return storyboard.map((page, index) => ({
    id: page.pageId,
    title: `第 ${index + 1} 页`,
    goal: '',
    beatIds: [],
  }))
}

function readModelIssue(value: unknown, index: number, pageIds: Set<string>): StoryboardIssue | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null
  const record = value as Record<string, unknown>
  const pageId = typeof record.pageId === 'string' ? record.pageId.trim() : ''
  if (!pageIds.has(pageId)) return null

  const panel = record.panel
  const slot: 0 | 1 | null = panel === 1 || panel === 0 ? 0 : panel === 2 ? 1 : null
  const severity =
    record.severity === 'error' || record.severity === 'fix' || record.severity === 'warn' ? record.severity : 'warn'
  const fieldValue = typeof record.field === 'string' ? record.field.trim() : ''
  const field = SCAN_FIELDS.find((item) => item === fieldValue) ?? null
  const code = (typeof record.code === 'string' ? record.code.trim().slice(0, 60) : '') || `model-${index}`
  const message = typeof record.message === 'string' ? record.message.trim().slice(0, 240) : ''
  if (!message) return null
  const suggestion = typeof record.suggestion === 'string' ? record.suggestion.trim().slice(0, 240) : ''

  return {
    id: `${pageId}-${slot ?? 'page'}-${code}`,
    pageId,
    slot,
    severity,
    code,
    field,
    message,
    suggestion: suggestion || null,
  }
}

/**
 * 分镜体检：规则问题由调用方先跑，这里只负责模型能看出的“表演/节奏”问题。
 * 输出只报问题，不改分镜；severity=fix 的问题才允许后续自动修正。
 */
export async function scanStoryboard(
  ctx: ScriptContext,
  source: string,
  beats: StoryBeat[],
  pagePlan: PagePlanItem[],
  storyboard: StoryboardPage[],
  castNames: string[] = [],
): Promise<StoryboardScanResult> {
  if (storyboard.length === 0) return { summary: '还没有分镜', issues: [] }

  const plan = pagePlan.length > 0 ? pagePlan : planFromStoryboard(storyboard)
  const chunks = chunkPagePlan(plan, 3)
  const issues: StoryboardIssue[] = []
  const summaries: string[] = []

  for (const [index, chunk] of chunks.entries()) {
    const chunkPages = chunk
      .map((page) => storyboard.find((item) => item.pageId === page.id))
      .filter((page): page is StoryboardPage => Boolean(page))
    if (chunkPages.length === 0) continue
    const pageIds = new Set(chunkPages.map((page) => page.pageId))
    const castLine = castNames.length > 0 ? `角色：${castNames.join('、')}` : ''
    const prompt = `你是分镜审核。只找具体、可执行的问题，不做审美发挥；只输出 JSON。
输出格式：
{
  "summary": "一句话结论",
  "issues": [
    {
      "pageId": "p1",
      "panel": 1,
      "severity": "fix",
      "code": "vague-action",
      "field": "action",
      "message": "给用户看的问题",
      "suggestion": "怎么改"
    }
  ]
}
规则：
- pageId 必须来自本次分镜；
- panel: 1=上格，2=下格；整页问题省略 panel；
- severity: error 只用于会导致生图无法进行的问题；fix 只用于 action/expression/shot/composition/props 的机械问题（太抽象、重复、缺失、镜头单调）；headline/scene/页面结构的问题用 warn，绝不要用 fix 改标题或场景；
- field 只能是 headline/scene/action/expression/shot/composition/props；
- 最多 12 条；没有问题就返回空 issues；
- 不要写解释，只输出 JSON。

本次页面规划：
${JSON.stringify(chunk, null, 2)}

本次分镜：
${JSON.stringify(chunkPages, null, 2)}

情绪曲线：
${JSON.stringify(beats, null, 2)}

${castLine}

长文（截断）：
${sourceBlock(source.slice(0, 4000))}`

    const json = await requestJson(ctx, prompt, 1800, `分镜体检 ${index + 1}/${chunks.length}`, {
      maxMaxTokens: 4000,
      temperature: 0.2,
      retryPrompt: '只输出 JSON；pageId 必须来自给定分镜；issues 最多 12 条；不要解释。',
      validate: (data) => {
        const rawIssues = asArray(data.issues, 'issues')
        if (rawIssues.length === 0) return
        const matched = rawIssues.some((item) => {
          if (typeof item !== 'object' || item === null || Array.isArray(item)) return false
          const record = item as Record<string, unknown>
          return typeof record.pageId === 'string' && pageIds.has(record.pageId.trim())
        })
        if (!matched) {
          throw new AppError({ kind: 'validation', message: '分镜体检返回的页码不在本次分镜里' })
        }
      },
    })

    const rawIssues = asArray(json.issues, 'issues')
    for (const [issueIndex, item] of rawIssues.entries()) {
      const parsed = readModelIssue(item, issueIndex, pageIds)
      if (parsed) issues.push(parsed)
    }
    if (typeof json.summary === 'string' && json.summary.trim()) summaries.push(json.summary.trim())
  }

  return {
    summary: summaries.length > 0 ? summaries.join('；') : summarizeScan(issues).text,
    issues,
  }
}

/**
 * 一次性自动修正：只把 severity=fix 的表演问题交给模型，返回合并后的完整分镜。
 * 标题/场景由 applyPerformanceFix 强制保留原值，模型改了也会被忽略。
 */
export async function autoFixStoryboard(
  ctx: ScriptContext,
  source: string,
  beats: StoryBeat[],
  pagePlan: PagePlanItem[],
  storyboard: StoryboardPage[],
  issues: StoryboardIssue[],
  castNames: string[] = [],
): Promise<StoryboardPage[]> {
  const fixable = issues.filter(
    (item) =>
      item.severity === 'fix' && item.slot !== null && item.field !== null && PERFORMANCE_FIELDS.has(item.field),
  )
  if (fixable.length === 0) return storyboard

  const plan = pagePlan.length > 0 ? pagePlan : planFromStoryboard(storyboard)
  const affectedIds = new Set(fixable.map((item) => item.pageId))
  const affectedPlan = plan.filter((page) => affectedIds.has(page.id))
  if (affectedPlan.length === 0) return storyboard

  const chunks = chunkPagePlan(affectedPlan, 3)
  const results: StoryboardPage[][] = []

  for (const [index, chunk] of chunks.entries()) {
    const chunkPages = chunk
      .map((page) => storyboard.find((item) => item.pageId === page.id))
      .filter((page): page is StoryboardPage => Boolean(page))
    if (chunkPages.length === 0) continue
    const chunkIssues = fixable.filter((item) => chunk.some((page) => page.id === item.pageId))
    const castLine = castNames.length > 0 ? `角色：${castNames.join('、')}` : ''
    const prompt = `只修正下面这些页的表演字段：action/expression/shot/composition/props。
必须原样保留 headline 和 scene；pageId 和页数不能变；每页固定 2 格。
把太抽象、重复、缺失的表演写具体，保留原故事和人物关系。
输出与分镜相同的 JSON：
{
  "pages": [
    {
      "pageId": "p1",
      "panels": [
        { "headline": "原样", "action": "新动作", "expression": "新表情", "scene": "原样", "shot": "新景别", "composition": "新构图", "props": "新道具" },
        { "headline": "原样", "action": "新动作", "expression": "新表情", "scene": "原样", "shot": "新景别", "composition": "新构图", "props": "新道具" }
      ]
    }
  ]
}
只输出 JSON。

本次要修的页：
${JSON.stringify(chunkPages, null, 2)}

要修的问题：
${JSON.stringify(
  chunkIssues.map((item) => ({
    pageId: item.pageId,
    panel: item.slot === 0 ? 1 : 2,
    field: item.field,
    message: item.message,
    suggestion: item.suggestion,
  })),
  null,
  2,
)}

情绪曲线：
${JSON.stringify(beats, null, 2)}

${castLine}

长文（截断）：
${sourceBlock(source.slice(0, 4000))}`

    const json = await requestJson(ctx, prompt, 3200, `分镜修正 ${index + 1}/${chunks.length}`, {
      maxMaxTokens: 8000,
      retryPrompt: '只输出完整 JSON；保留 headline/scene；每页两格，action/expression 不能为空。',
      validate: (data) => {
        const missing = missingStoryboardPanels(data.pages, chunk)
        if (missing.length > 0) {
          throw new AppError({
            kind: 'validation',
            message: `自动修正后的分镜不完整：${missing.join('、')}`,
            detail: '已自动重试；仍不完整时会保留原始分镜。',
          })
        }
      },
    })
    results.push(parseStoryboardPages(json.pages, chunk))
  }

  if (results.length === 0) return storyboard
  const merged = mergeStoryboardChunks([storyboard, ...results], plan)
  return applyPerformanceFix(storyboard, merged)
}

export interface PublishMetaInput {
  source: string
  note?: { title?: string; desc?: string; tags?: string[] } | null
  brief: ContentBrief | null
  beats: StoryBeat[]
  storyboard: StoryboardPage[]
  tone?: string
  /** 项目级账号定位、目标人群和搜索词。 */
  distribution?: ComicDistribution
}

export interface GeneratedPublishMeta {
  title: string
  caption: string
  tags: string[]
}

function cleanTag(value: string, language: ContentLanguage = 'zh'): string {
  const tag = value.trim().replace(/^#+/, '').replace(/\s+/g, '').slice(0, 24)
  return language === 'en' ? tag.toLowerCase() : tag
}

const TONE_EN: Record<string, string> = {
  '保留原笔记的摆烂/丧萌感': 'keep the original note’s tired, self-deprecating, quietly cute tone',
  '更丧、更自嘲': 'more tired and self-deprecating',
  '更暖、更治愈': 'warmer and more comforting',
  '更犀利、更有反转': 'sharper, with a stronger twist',
}

function toneText(tone: string | undefined, language: ContentLanguage = 'zh'): string {
  const value = tone?.trim() || '保留原笔记的摆烂/丧萌感'
  if (language !== 'en') return value
  return TONE_EN[value] ?? 'keep the original note’s tired, self-deprecating, quietly cute tone'
}

/** 从长文/简报/分镜生成小红书发布标题、正文和标签。 */
export async function generatePublishMeta(ctx: ScriptContext, input: PublishMetaInput): Promise<GeneratedPublishMeta> {
  const headlines = input.storyboard
    .flatMap((page) => page.panels.map((panel) => panel.headline.trim()).filter(Boolean))
    .join('\n')
  const language = ctx.language ?? 'zh'
  const limits = publishLimits(language)
  const noteLine = input.note
    ? language === 'en'
      ? `Original note title: ${input.note.title || 'none'}\nOriginal note body: ${input.note.desc || 'none'}\nOriginal note tags: ${(input.note.tags ?? []).join(', ') || 'none'}`
      : `笔记原标题：${input.note.title || '无'}\n笔记原正文：${input.note.desc || '无'}\n笔记原标签：${(input.note.tags ?? []).join('、') || '无'}`
    : language === 'en'
      ? 'No note metadata; write from the long text and storyboard.'
      : '没有笔记元数据，按长文和分镜写。'

  const prompt =
    language === 'en'
      ? `You are a Xiaohongshu-style content editor. Write publishable note metadata from the long text, content brief, and storyboard headlines.
Output JSON:
{
  "title": "note title, max ${limits.title} characters, with a hook, no Markdown",
  "caption": "note body, max ${limits.caption} characters, keep the source facts and emotion, use paragraphs, emoji allowed; do not invent details",
  "tags": ["5-10 tags without #, arranged as 2 broad + 3 scene + 2 long-tail tags"]
}
Requirements:
- title and caption must describe the same story as the storyboard headlines;
- the title must contain at least one audience or scene keyword;
- the first two lines of the caption must hook readers and naturally include 2-3 target search terms;
- end the caption with one concrete question to invite comments;
- no off-platform calls like "click the link" or "follow me";
- tone: ${toneText(input.tone, language)};
- output JSON only, no explanation.
${distributionBlock(input.distribution, language)}
${noteLine}

Content brief:
${JSON.stringify(input.brief, null, 2)}

Emotional beats:
${JSON.stringify(input.beats, null, 2)}

Storyboard headlines:
${headlines || 'none'}

Long text:
"""
${input.source.slice(0, 12000)}
"""`
      : `你是小红书内容编辑。根据长文、简报和分镜标题，写一条可以直接发布的笔记元数据。
输出 JSON：
{
  "title": "笔记标题，不超过 ${limits.title} 字，有钩子，不要 Markdown",
  "caption": "笔记正文，不超过 ${limits.caption} 字，保留原文事实和情绪，分段，可以用 emoji；不要编造原文没有的信息",
  "tags": ["5-10 个标签，不带 #，按 2 个大词 + 3 个场景词 + 2 个长尾词排列"]
}
要求：
- 标题和正文必须和分镜标题讲的是同一件事；
- 标题必须包含至少一个人群词或场景词；
- 正文前两行是钩子，自然出现 2-3 个目标搜索词；
- 正文结尾用一句具体问题引导评论；
- 正文不要写“点击链接”“关注我”等平台外导流；
- 语气：${toneText(input.tone, language)}；
- 只输出 JSON，不要解释。
${distributionBlock(input.distribution, language)}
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

  const json = await requestJson(ctx, prompt, 2200, '发布文案', { system: systemPrompt(ctx) })
  const rawTags = Array.isArray(json.tags) ? asStringArray(json.tags, 'tags', MAX_NOTE_TAGS * 2) : []
  const preferredTags = input.distribution?.searchTerms ?? []
  const tags = [
    ...new Set(
      [...preferredTags, ...rawTags, ...(input.note?.tags ?? [])].map((tag) => cleanTag(tag, language)).filter(Boolean),
    ),
  ].slice(0, MAX_NOTE_TAGS)
  const title =
    asOptionalString(json.title, limits.title).slice(0, limits.title) ||
    (input.note?.title ?? '').trim().slice(0, limits.title)
  const caption =
    asOptionalString(json.caption, limits.caption).slice(0, limits.caption) ||
    (input.note?.desc ?? '').trim().slice(0, limits.caption)

  if (!title) {
    throw new AppError({ kind: 'validation', message: '发布标题为空，请手动填写或重新生成' })
  }
  if (!caption) {
    throw new AppError({ kind: 'validation', message: '发布正文为空，请手动填写或重新生成' })
  }
  return { title, caption, tags }
}
