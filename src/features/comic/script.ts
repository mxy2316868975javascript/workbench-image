import {
  BEAT_PURPOSES,
  type BeatPurpose,
  type ContentBrief,
  MAX_PAGES,
  MAX_SCRIPT_SOURCE,
  type PagePlanItem,
  type StoryBeat,
  type StoryboardPage,
  type StoryboardPanel,
} from '@/lib/comic'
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
只输出 JSON，不要输出 Markdown 代码块、解释或前后缀。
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

async function requestJson(
  ctx: ScriptContext,
  userPrompt: string,
  maxTokens: number,
  label: string,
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
    },
    {
      baseMaxTokens: Math.max(1200, maxTokens),
      maxMaxTokens: 8000,
      signal: ctx.signal,
      logLabel: label,
      connectTimeoutMs: 60_000,
      idleTimeoutMs: 180_000,
      parse: (raw) => asRecord(extractJson(raw), label),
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

/** L3：页面规划。页数由模型按内容决定，但限制在 1-12 页。 */
export async function generatePagePlan(ctx: ScriptContext, beats: StoryBeat[]): Promise<PagePlanItem[]> {
  if (beats.length === 0) {
    throw new AppError({ kind: 'validation', message: '先生成情绪曲线' })
  }

  const prompt = `把情绪转折映射成页面。页数由内容决定，6-10 页；每页 1-2 个转折；每页只完成一个目标。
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
- 不要遗漏 beats。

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
  const prompt = `为每页写 2 格分镜。标题会后期叠加在图上，所以画面里不要出现任何文字。
输出 JSON：
{
  "pages": [
    {
      "pageId": "p1",
      "panels": [
        {
          "headline": "图上标题，不超过 12 字，可用 [[ ]] 标橙色强调",
          "scene": "画面描述：主体+动作+构图+情绪，一句话；不要写文字/对话气泡/水印；顶部留空"
        },
        {
          "headline": "第二格标题",
          "scene": "第二格画面描述"
        }
      ]
    }
  ]
}
要求：
- 每页固定 2 格；
- pageId 必须来自页面规划；
- headline 是短句，不要解释；
- scene 只写视觉，不写对白；
${castLine}

页面规划：
${JSON.stringify(pagePlan, null, 2)}

情绪曲线：
${JSON.stringify(beats, null, 2)}

${sourceBlock(source)}`

  const json = await requestJson(ctx, prompt, 3200, '分镜')
  const rawPages = asArray(json.pages, 'pages')
  const byPageId = new Map<string, Record<string, unknown>>()

  rawPages.forEach((item, index) => {
    const record = asRecord(item, `pages[${index}]`)
    if (typeof record.pageId === 'string' && record.pageId.trim()) {
      byPageId.set(record.pageId.trim(), record)
    }
  })

  return pagePlan.map((page, index) => {
    const record = byPageId.get(page.id) ?? (rawPages[index] ? asRecord(rawPages[index], `pages[${index}]`) : {})
    const rawPanels = Array.isArray(record.panels) ? record.panels : []

    const panels = [0, 1].map((panelIndex) => {
      const rawPanel = rawPanels[panelIndex]
      if (!rawPanel) return { headline: '', scene: '' }
      const panel = asRecord(rawPanel, `panels[${panelIndex}]`)
      return {
        headline: asOptionalString(panel.headline, 80),
        scene: asOptionalString(panel.scene, 500),
      }
    })

    return {
      pageId: page.id,
      panels: panels as [StoryboardPanel, StoryboardPanel],
    }
  })
}
