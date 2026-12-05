/**
 * 文本生成：剧本、页面规划、画面脚本。
 * 传输或 JSON 解析失败会抛错，调用方保留原草稿；单个字段缺失回填空字符串，方便手改。
 */

import { AppError } from '@/lib/errors'
import { chatJson } from '@/lib/openai/json'
import type { OpenAIEndpoint } from '@/lib/openai/types'
import { DEFAULT_PANEL_SIZE, MAX_CONTENT_PAGES } from '../constants.ts'
import type { ContentPagePlan, ContentScript, PanelRole, PanelSpec } from '../types.ts'
import {
  buildPagePlanPrompt,
  buildPanelSpecPrompt,
  buildScriptPrompt,
  type PagePlanPromptInput,
  type PanelSpecPromptInput,
  type ScriptPrompt,
  type ScriptPromptInput,
} from './prompts.ts'

export interface TextGenerationContext {
  endpoint: OpenAIEndpoint
  model: string
  signal?: AbortSignal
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
  if (objectStart !== -1 && objectEnd > objectStart) candidates.push(text.slice(objectStart, objectEnd + 1))
  const arrayStart = text.indexOf('[')
  const arrayEnd = text.lastIndexOf(']')
  if (arrayStart !== -1 && arrayEnd > arrayStart) candidates.push(text.slice(arrayStart, arrayEnd + 1))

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
    detail: raw.slice(0, 600),
  })
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}

function rootRecord(value: unknown, label: string): Record<string, unknown> {
  if (Array.isArray(value)) {
    const first = asRecord(value[0])
    if (first) return first
  }
  const record = asRecord(value)
  if (!record) {
    throw new AppError({
      kind: 'validation',
      message: `模型返回的${label}不是 JSON 对象`,
      detail: JSON.stringify(value).slice(0, 400),
    })
  }
  return record
}

function rawList(value: unknown): unknown[] {
  if (Array.isArray(value)) return value
  const record = asRecord(value)
  return record && Array.isArray(record.pages) ? record.pages : []
}

function readString(value: unknown, maxLength: number): string {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : ''
}

function readStringArray(value: unknown, maxItems: number, maxLength: number): string[] {
  if (!Array.isArray(value)) return []
  const result: string[] = []
  for (const item of value) {
    const text = readString(item, maxLength)
    if (text && !result.includes(text)) result.push(text)
    if (result.length >= maxItems) break
  }
  return result
}

function readPanelTasks(record: Record<string, unknown>): [string, string] {
  const source = Array.isArray(record.panelTasks) ? record.panelTasks : Array.isArray(record.tasks) ? record.tasks : []
  return [readString(source[0], 300), readString(source[1], 300)]
}

function uniqueId(value: string, fallback: string, used: Set<string>): string {
  const base = value || fallback
  let id = base
  let suffix = 2
  while (used.has(id)) {
    id = `${base}-${suffix}`
    suffix += 1
  }
  used.add(id)
  return id
}

function readPanelRole(value: unknown, fallback: PanelRole): PanelRole {
  return value === 'hook' || value === 'body' || value === 'turn' || value === 'ending' ? value : fallback
}

async function requestJson(
  ctx: TextGenerationContext,
  label: string,
  prompt: ScriptPrompt,
  options: { maxTokens: number; temperature: number },
): Promise<unknown> {
  if (!ctx.model.trim()) {
    throw new AppError({ kind: 'validation', message: '请先配置文本模型' })
  }
  const result = await chatJson(
    ctx.endpoint,
    {
      model: ctx.model,
      messages: [
        { role: 'system', content: prompt.system },
        { role: 'user', content: prompt.user },
      ],
      temperature: options.temperature,
      // 非流式要等整段 JSON 生成完才返回响应头，长输出会撞上 30 秒连接超时。
      stream: true,
    },
    {
      baseMaxTokens: Math.max(800, options.maxTokens),
      maxMaxTokens: 8000,
      signal: ctx.signal,
      logLabel: label,
      connectTimeoutMs: 60_000,
      idleTimeoutMs: 180_000,
      parse: (raw) => extractJson(raw),
    },
  )
  return result.data
}

export function emptyScript(topic = ''): ContentScript {
  return { topic: topic.trim().slice(0, 80), hook: '', body: '', turn: '', ending: '', cta: '' }
}

export function emptyPagePlan(count = 1): ContentPagePlan[] {
  const size = Math.min(MAX_CONTENT_PAGES, Math.max(1, Math.trunc(count)))
  return Array.from({ length: size }, (_, index) => ({
    pageId: `page-${index + 1}`,
    title: '',
    goal: '',
    panelTasks: ['', ''] as [string, string],
  }))
}

function basePanel(page: ContentPagePlan, index: 0 | 1, role: PanelRole): PanelSpec {
  return {
    id: `${page.pageId}-panel-${index + 1}`,
    index,
    role,
    scene: page.panelTasks[index]?.trim() || '',
    characterIds: [],
    action: '',
    expression: '',
    props: [],
    background: '',
    composition: '',
    textZone: '',
    negativePrompt: '',
    size: DEFAULT_PANEL_SIZE,
    promptOverride: '',
    seed: null,
    status: 'empty',
    selectedImageId: null,
    candidateImageIds: [],
    error: null,
  }
}

/** 生成失败时给 UI 用的空画面脚本：结构与正常结果一致，字段可编辑。 */
export function emptyPanelSpecs(page: ContentPagePlan, isLastPage = true): PanelSpec[] {
  return [basePanel(page, 0, 'hook'), basePanel(page, 1, isLastPage ? 'ending' : 'turn')]
}

export async function generateScript(ctx: TextGenerationContext, input: ScriptPromptInput): Promise<ContentScript> {
  const root = await requestJson(ctx, '剧本', buildScriptPrompt(input), { maxTokens: 1600, temperature: 0.7 })
  const record = rootRecord(root, '剧本')
  return {
    topic: readString(record.topic, 80) || input.topic.trim().slice(0, 80),
    hook: readString(record.hook, 120),
    body: readString(record.body, 800),
    turn: readString(record.turn, 200),
    ending: readString(record.ending, 300),
    cta: readString(record.cta, 80),
  }
}

export async function generatePagePlan(
  ctx: TextGenerationContext,
  input: PagePlanPromptInput,
): Promise<ContentPagePlan[]> {
  const root = await requestJson(ctx, '页面规划', buildPagePlanPrompt(input), {
    maxTokens: 2200,
    temperature: 0.5,
  })
  const count = Math.min(MAX_CONTENT_PAGES, Math.max(1, Math.trunc(input.pageCount ?? 1)))
  const used = new Set<string>()
  const pages: ContentPagePlan[] = []
  for (const item of rawList(root).slice(0, count)) {
    const record = asRecord(item) ?? {}
    pages.push({
      pageId: uniqueId(readString(record.pageId, 60), `page-${pages.length + 1}`, used),
      title: readString(record.title, 80),
      goal: readString(record.goal, 160),
      panelTasks: readPanelTasks(record),
    })
  }
  // 页数不够时补空页，保证后续画面脚本和布局有稳定结构。
  const placeholders = emptyPagePlan(count)
  while (pages.length < count) {
    const next = placeholders[pages.length]
    if (!next) break
    pages.push({ ...next, pageId: uniqueId(next.pageId, `page-${pages.length + 1}`, used) })
  }
  return pages
}

function normalizePanelSpec(
  raw: unknown,
  page: ContentPagePlan,
  index: 0 | 1,
  isLastPage: boolean,
  characters: NonNullable<PanelSpecPromptInput['characters']>,
): PanelSpec {
  const record = asRecord(raw) ?? {}
  const fallbackRole: PanelRole = index === 0 ? 'hook' : isLastPage ? 'ending' : 'turn'
  const characterIds: string[] = []
  for (const token of readStringArray(record.characterIds, 6, 60)) {
    const match = characters.find((item) => item.id === token || item.name === token)
    if (match && !characterIds.includes(match.id)) characterIds.push(match.id)
  }

  return {
    id: `${page.pageId}-panel-${index + 1}`,
    index,
    role: readPanelRole(record.role, fallbackRole),
    scene: readString(record.scene, 600) || page.panelTasks[index]?.trim() || '',
    characterIds,
    action: readString(record.action, 300),
    expression: readString(record.expression, 120),
    props: readStringArray(record.props, 8, 60),
    background: readString(record.background, 200),
    composition: readString(record.composition, 200),
    textZone: readString(record.textZone, 120),
    negativePrompt: readString(record.negativePrompt, 400),
    size: DEFAULT_PANEL_SIZE,
    promptOverride: '',
    seed: null,
    status: 'empty',
    selectedImageId: null,
    candidateImageIds: [],
    error: null,
  }
}

/** 返回与 plan 对齐的二维数组：每个页面固定两个 PanelSpec。 */
export async function generatePanelSpecs(
  ctx: TextGenerationContext,
  input: PanelSpecPromptInput,
): Promise<PanelSpec[][]> {
  if (input.plan.length === 0) {
    throw new AppError({ kind: 'validation', message: '先生成页面规划' })
  }
  const root = await requestJson(ctx, '画面脚本', buildPanelSpecPrompt(input), {
    maxTokens: 3200,
    temperature: 0.5,
  })

  const byPageId = new Map<string, Record<string, unknown>>()
  const positional: Record<string, unknown>[] = []
  for (const item of rawList(root)) {
    const record = asRecord(item)
    if (!record) continue
    positional.push(record)
    const pageId = readString(record.pageId, 60)
    if (pageId && !byPageId.has(pageId)) byPageId.set(pageId, record)
  }

  const characters = input.characters ?? []
  return input.plan.map((page, pageIndex) => {
    const record = byPageId.get(page.pageId) ?? positional[pageIndex] ?? {}
    const panels = Array.isArray(record.panels) ? record.panels : []
    const isLastPage = pageIndex === input.plan.length - 1
    return [
      normalizePanelSpec(panels[0], page, 0, isLastPage, characters),
      normalizePanelSpec(panels[1], page, 1, isLastPage, characters),
    ]
  })
}
