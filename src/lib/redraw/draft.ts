/** 双格重绘草稿模型：类型、默认值、旧草稿迁移与由草稿派生提示词/发布兜底。 */

import type { LinkSource } from '../link/types.ts'
import { normalizePanelBrief, type PanelBriefItem } from './briefs.ts'
import { buildCharacterPromptText, buildCoverPrompt, buildPanelPrompt, DEFAULT_STYLE_PROMPT } from './prompt.ts'
import { type CoverPlan, fallbackPublishPlan, type PublishPlan } from './publish.ts'
import { type CharacterMode, generationBlankRatios } from './template.ts'

export type RedrawSourceLayout = 'two-panel' | 'single' | 'multi' | 'text' | 'link-text'

export type RedrawCopyOrigin = 'original' | 'split' | 'link-text' | 'question'

export interface RedrawCopyItem {
  index: number
  top: string
  bottom: string
  /** 来源图索引；链接文字拆出的文案为 null；旧草稿缺省时按 index 兼容 */
  sourceImageIndex?: number | null
  sourceLayout?: RedrawSourceLayout
  origin?: RedrawCopyOrigin
  inferredBottom?: boolean
}

const SOURCE_LAYOUTS = new Set<RedrawSourceLayout>(['two-panel', 'single', 'multi', 'text', 'link-text'])

/** 文案项对应的来源图索引，兼容旧草稿没有 sourceImageIndex 的情况。 */
export function sourceImageIndexOf(item: RedrawCopyItem): number | null {
  if (item.sourceImageIndex === null) return null
  if (typeof item.sourceImageIndex === 'number' && Number.isFinite(item.sourceImageIndex)) {
    return Math.trunc(item.sourceImageIndex)
  }
  return item.index
}

export function normalizeCopyItems(value: unknown): RedrawCopyItem[] {
  if (!Array.isArray(value)) return []
  const items: RedrawCopyItem[] = []
  for (const [position, raw] of value.entries()) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue
    const record = raw as Record<string, unknown>
    const index =
      typeof record.index === 'number' && Number.isFinite(record.index) ? Math.trunc(record.index) : position
    const rawSource = record.sourceImageIndex
    const sourceImageIndex =
      rawSource === null
        ? null
        : typeof rawSource === 'number' && Number.isFinite(rawSource)
          ? Math.trunc(rawSource)
          : index
    const rawLayout = typeof record.sourceLayout === 'string' ? record.sourceLayout : ''
    const sourceLayout: RedrawSourceLayout = SOURCE_LAYOUTS.has(rawLayout as RedrawSourceLayout)
      ? (rawLayout as RedrawSourceLayout)
      : 'two-panel'
    const origin: RedrawCopyOrigin =
      record.origin === 'split' || record.origin === 'link-text' || record.origin === 'question'
        ? record.origin
        : 'original'
    items.push({
      index,
      top: typeof record.top === 'string' ? record.top : '',
      bottom: typeof record.bottom === 'string' ? record.bottom : '',
      sourceImageIndex,
      sourceLayout,
      origin,
      inferredBottom: record.inferredBottom === true,
    })
  }
  return items
}

export type RedrawPanelName = 'top' | 'bottom'

export interface RedrawManualQa {
  copy: boolean
  character: boolean
  leak: boolean
  visual: boolean
  publish: boolean
}

export interface PanelGenerationSnapshot {
  prompt: string
  copy: string
  brief: string
  generatedAt: string
}

export interface CoverGenerationSnapshot {
  prompt: string
  title: string
  subtitle: string
  generatedAt: string
}

export interface RedrawGenerationSnapshots {
  panels: Record<string, PanelGenerationSnapshot>
  cover?: CoverGenerationSnapshot
  publishBasedOn?: { copy: string; brief: string }
}

export interface RedrawStyleOverride {
  /** 角色卡自带的画风提示词，覆盖工作流默认 stylePrompt */
  prompt: string
  /** 是否继续附带工作流的风格参考图 */
  useStyleReference: boolean
}

export interface RedrawDraft {
  draftId: string
  historyId: string
  url: string
  urlInput: string
  /** 提问起稿的用户输入；链接来源任务为空字符串 */
  question: string
  source: LinkSource | null
  copy: RedrawCopyItem[]
  briefs: PanelBriefItem[]
  selected: number[]
  characterMode: CharacterMode
  characterCardId: string
  characterName: string
  characterDescription: string
  characterPrompt: string
  characterLabel: string
  characterTextGenerated: boolean
  stylePrompt: string
  /** 角色自带画风覆盖；null 或缺省时使用工作流默认 stylePrompt */
  styleOverride?: RedrawStyleOverride | null
  credit: { originalAuthor: string; originalUrl: string; note: string }
  manualQa: RedrawManualQa
  publish: PublishPlan | null
  warnings: string[]
  generation?: RedrawGenerationSnapshots
  /** 角色质检失败后按图片记录的补充要求，重生成时拼进提示词 */
  characterQaFeedback?: Record<number, string>
  updatedAt: string
}

export function createDefaultDraft(): RedrawDraft {
  return {
    draftId: 'redraw:scratch',
    historyId: '',
    url: '',
    urlInput: '',
    question: '',
    source: null,
    copy: [],
    briefs: [],
    selected: [],
    characterMode: 'card',
    characterCardId: '',
    characterName: '',
    characterDescription: '',
    characterPrompt: '',
    characterLabel: '',
    characterTextGenerated: false,
    stylePrompt: DEFAULT_STYLE_PROMPT,
    styleOverride: null,
    credit: { originalAuthor: '', originalUrl: '', note: '' },
    manualQa: { copy: false, character: false, leak: false, visual: false, publish: false },
    publish: null,
    warnings: [],
    generation: { panels: {} },
    characterQaFeedback: {},
    updatedAt: new Date().toISOString(),
  }
}

function normalizeGeneration(raw: unknown): RedrawGenerationSnapshots {
  const panels: Record<string, PanelGenerationSnapshot> = {}
  const result: RedrawGenerationSnapshots = { panels }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return result
  const record = raw as Record<string, unknown>
  if (record.panels && typeof record.panels === 'object' && !Array.isArray(record.panels)) {
    for (const [key, value] of Object.entries(record.panels as Record<string, unknown>)) {
      if (!value || typeof value !== 'object' || Array.isArray(value)) continue
      const item = value as Record<string, unknown>
      if (
        typeof item.prompt === 'string' &&
        item.prompt.trim() &&
        typeof item.copy === 'string' &&
        typeof item.brief === 'string' &&
        typeof item.generatedAt === 'string' &&
        item.generatedAt
      ) {
        panels[key] = {
          prompt: item.prompt,
          copy: item.copy,
          brief: item.brief,
          generatedAt: item.generatedAt,
        }
      }
    }
  }
  if (record.cover && typeof record.cover === 'object' && !Array.isArray(record.cover)) {
    const cover = record.cover as Record<string, unknown>
    if (
      typeof cover.prompt === 'string' &&
      cover.prompt.trim() &&
      typeof cover.title === 'string' &&
      typeof cover.subtitle === 'string' &&
      typeof cover.generatedAt === 'string' &&
      cover.generatedAt
    ) {
      result.cover = {
        prompt: cover.prompt,
        title: cover.title,
        subtitle: cover.subtitle,
        generatedAt: cover.generatedAt,
      }
    }
  }
  if (record.publishBasedOn && typeof record.publishBasedOn === 'object' && !Array.isArray(record.publishBasedOn)) {
    const based = record.publishBasedOn as Record<string, unknown>
    if (typeof based.copy === 'string' && typeof based.brief === 'string') {
      result.publishBasedOn = { copy: based.copy, brief: based.brief }
    }
  }
  return result
}

export function normalizeBriefs(value: unknown): PanelBriefItem[] {
  if (!Array.isArray(value)) return []
  const items: PanelBriefItem[] = []
  for (const [position, raw] of value.entries()) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue
    const record = raw as Record<string, unknown>
    const index = typeof record.index === 'number' ? record.index : position
    items.push({
      index,
      top: normalizePanelBrief(record.top),
      bottom: normalizePanelBrief(record.bottom),
    })
  }
  return items
}

export function isLegacyTextDraft(raw: unknown): boolean {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false
  const value = (raw as Record<string, unknown>).textSource
  return value !== null && value !== undefined
}

function normalizeStyleOverride(value: unknown): RedrawStyleOverride | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const record = value as Record<string, unknown>
  const prompt = typeof record.prompt === 'string' ? record.prompt.trim() : ''
  if (!prompt) return null
  return { prompt, useStyleReference: record.useStyleReference === true }
}

function normalizeQaFeedback(value: unknown): Record<number, string> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
  const result: Record<number, string> = {}
  for (const [rawKey, rawValue] of Object.entries(value as Record<string, unknown>)) {
    const key = Number(rawKey)
    if (!Number.isInteger(key) || typeof rawValue !== 'string') continue
    const text = rawValue.trim()
    if (text) result[key] = text
  }
  return result
}

export function normalizeDraft(raw: unknown): RedrawDraft {
  const base = createDefaultDraft()
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return base
  const record = { ...(raw as Partial<RedrawDraft> & Record<string, unknown>) }
  delete record.textSource
  const url = typeof record.url === 'string' ? record.url : ''
  return {
    ...base,
    ...record,
    draftId: typeof record.draftId === 'string' && record.draftId ? record.draftId : base.draftId,
    historyId: typeof record.historyId === 'string' ? record.historyId : '',
    url,
    urlInput: typeof record.urlInput === 'string' ? record.urlInput : url,
    question: typeof record.question === 'string' ? record.question.trim() : '',
    source: record.source && typeof record.source === 'object' && !Array.isArray(record.source) ? record.source : null,
    copy: normalizeCopyItems(record.copy),
    briefs: normalizeBriefs(record.briefs),
    selected: Array.isArray(record.selected) ? record.selected : [],
    warnings: Array.isArray(record.warnings) ? record.warnings : [],
    credit: { ...base.credit, ...(record.credit ?? {}) },
    manualQa: { ...base.manualQa, ...(record.manualQa ?? {}) },
    publish:
      record.publish && typeof record.publish === 'object' && !Array.isArray(record.publish)
        ? (record.publish as PublishPlan)
        : null,
    stylePrompt:
      typeof record.stylePrompt === 'string' && record.stylePrompt.trim() ? record.stylePrompt : base.stylePrompt,
    styleOverride: normalizeStyleOverride(record.styleOverride),
    generation: normalizeGeneration(record.generation),
    characterQaFeedback: normalizeQaFeedback(record.characterQaFeedback),
  }
}

export function characterPromptOf(draft: RedrawDraft): string {
  return (
    draft.characterPrompt ||
    buildCharacterPromptText({
      mode: draft.characterMode,
      name: draft.characterName,
      description: draft.characterDescription,
    })
  )
}

export function stylePromptOf(draft: RedrawDraft): string {
  return draft.styleOverride?.prompt || draft.stylePrompt
}

export function styleReferenceEnabled(draft: RedrawDraft): boolean {
  return draft.styleOverride ? draft.styleOverride.useStyleReference : true
}

export function ensurePublishPlan(draft: RedrawDraft): PublishPlan {
  if (draft.publish) return draft.publish
  const fallback = fallbackPublishPlan(draft.copy, draft.source)
  return {
    platforms: fallback.platforms,
    cover: fallback.cover,
    seriesTag: fallback.seriesTag,
    activePlatform: 'xhs',
    generatedAt: new Date().toISOString(),
    model: '兜底模板',
    warnings: ['发布文案使用本地兜底模板'],
  }
}

export function promptForPanel(
  draft: RedrawDraft,
  characterRefCount: number,
  copy: RedrawCopyItem,
  brief: PanelBriefItem | undefined,
  panel: RedrawPanelName,
): string {
  const title = panel === 'top' ? copy.top : copy.bottom
  const ratios = generationBlankRatios(title)
  const briefItem = panel === 'top' ? brief?.top : brief?.bottom
  return buildPanelPrompt({
    characterPrompt: characterPromptOf(draft),
    characterRefCount: Math.max(1, characterRefCount),
    brief: briefItem?.description ?? '',
    expression: briefItem?.expression,
    action: briefItem?.action,
    gesture: briefItem?.gesture,
    shot: briefItem?.shot,
    staging: briefItem?.staging,
    feedback: draft.characterQaFeedback?.[copy.index],
    stylePrompt: stylePromptOf(draft),
    styleReference: styleReferenceEnabled(draft),
    topBlankRatio: ratios.topBlankRatio,
    illustrationTopRatio: ratios.illustrationTopRatio,
  })
}

export function promptForCover(draft: RedrawDraft, characterRefCount: number, cover: CoverPlan): string {
  return buildCoverPrompt({
    characterPrompt: characterPromptOf(draft),
    characterRefCount: Math.max(1, characterRefCount),
    title: cover.title,
    subtitle: cover.subtitle,
    expression: cover.expression,
    action: cover.action,
    gesture: cover.gesture,
    props: cover.props,
    composition: cover.composition,
    stylePrompt: stylePromptOf(draft),
    styleReference: styleReferenceEnabled(draft),
  })
}

export function buildDraftPrompts(draft: RedrawDraft, characterRefCount: number): RedrawCopyItem[] {
  return draft.copy.map((item) => {
    const brief = draft.briefs.find((entry) => entry.index === item.index)
    return {
      index: item.index,
      top: promptForPanel(draft, characterRefCount, item, brief, 'top'),
      bottom: promptForPanel(draft, characterRefCount, item, brief, 'bottom'),
    }
  })
}

export function panelSnapshotKey(imageIndex: number, panel: RedrawPanelName): string {
  return `${imageIndex}:${panel}`
}
