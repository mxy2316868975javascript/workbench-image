/** 双格重绘草稿模型：类型、默认值、旧草稿迁移与由草稿派生提示词/发布兜底。 */

import { resolveCompanionPermission } from '../characters/prompt.ts'
import type { LinkSource } from '../link/types.ts'
import { normalizePanelBrief, type PanelBriefItem } from './briefs.ts'
import { buildCharacterPromptText, buildCoverPrompt, buildPanelPrompt, DEFAULT_STYLE_PROMPT } from './prompt.ts'
import {
  type CoverPlan,
  fallbackPublishPlan,
  normalizeCoverPlan,
  PUBLISH_PLATFORMS,
  type PublishPlan,
} from './publish.ts'
import { formatSeriesPlanForCard, normalizeSeriesPlan, type RedrawSeriesPlan } from './series-plan.ts'
import {
  deriveSeriesTags,
  fallbackTagItems,
  normalizeTag,
  normalizeTagItems,
  type SeriesTags,
  tagItemsToTags,
} from './tags.ts'
import type { CharacterMode } from './template.ts'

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
  /** 是否显式启用角色卡自带画风；默认 false，始终优先生成复古图鉴风格 */
  useCharacterStyle?: boolean
  /** 角色自带画风覆盖；仅在 useCharacterStyle=true 时生效 */
  styleOverride?: RedrawStyleOverride | null
  /** 整组系列视觉规划；旧草稿或缺省时为 null */
  seriesPlan?: RedrawSeriesPlan | null
  /** 分镜生成时每卡文案签名，用于提示文案改动后分镜可能过期 */
  briefsCopyBasis?: Record<number, string>
  briefsGeneratedAt?: string
  credit: { originalAuthor: string; originalUrl: string; note: string }
  manualQa: RedrawManualQa
  publish: PublishPlan | null
  warnings: string[]
  generation?: RedrawGenerationSnapshots
  /** 角色质检失败后按图片记录的补充要求，重生成时拼进提示词 */
  characterQaFeedback?: Record<number, string>
  /** 封面丰富度质检失败后的重做反馈 */
  coverQaFeedback?: string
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
    useCharacterStyle: false,
    styleOverride: null,
    seriesPlan: null,
    briefsCopyBasis: {},
    briefsGeneratedAt: '',
    credit: { originalAuthor: '', originalUrl: '', note: '' },
    manualQa: { copy: false, character: false, leak: false, visual: false, publish: false },
    publish: null,
    warnings: [],
    generation: { panels: {} },
    characterQaFeedback: {},
    coverQaFeedback: '',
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
      typeof cover.generatedAt === 'string' &&
      cover.generatedAt
    ) {
      result.cover = {
        prompt: cover.prompt,
        title: cover.title,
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

function normalizeBriefsCopyBasis(value: unknown): Record<number, string> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
  const result: Record<number, string> = {}
  for (const [rawKey, rawValue] of Object.entries(value as Record<string, unknown>)) {
    const key = Number(rawKey)
    if (!Number.isInteger(key) || typeof rawValue !== 'string' || !rawValue) continue
    result[key] = rawValue
  }
  return result
}

function normalizePublishForDraft(
  rawPublish: Partial<PublishPlan> & Record<string, unknown>,
  copy: RedrawCopyItem[],
  source: LinkSource | null,
  lockedTitle?: string,
): PublishPlan {
  const derived = deriveSeriesTags(copy, source)
  const rawSeries =
    rawPublish.seriesTag && typeof rawPublish.seriesTag === 'object' && !Array.isArray(rawPublish.seriesTag)
      ? (rawPublish.seriesTag as Partial<SeriesTags>)
      : {}
  const seriesTag: SeriesTags = {
    zh: normalizeTag(rawSeries.zh || derived.zh, 'zh') || derived.zh,
    en: normalizeTag(rawSeries.en || derived.en, 'en') || derived.en,
  }
  const rawPlatforms =
    rawPublish.platforms && typeof rawPublish.platforms === 'object' && !Array.isArray(rawPublish.platforms)
      ? (rawPublish.platforms as Record<string, unknown>)
      : {}
  const platforms: Record<string, unknown> = {}
  for (const spec of PUBLISH_PLATFORMS) {
    const rawEntry = rawPlatforms[spec.id]
    if (!rawEntry || typeof rawEntry !== 'object' || Array.isArray(rawEntry)) continue
    const entry = rawEntry as Record<string, unknown>
    const series = seriesTag[spec.language]
    const fallbackPool = fallbackTagItems({ spec, copy, source, seriesTag: series })
    const rawTags = Array.isArray(entry.tagItems) && entry.tagItems.length > 0 ? entry.tagItems : entry.tags
    const tagItems = normalizeTagItems(rawTags, {
      spec,
      seriesTag: series,
      sourceTags: source?.tags ?? [],
      fillPool: fallbackPool,
    })
    platforms[spec.id] = { ...entry, tags: tagItemsToTags(tagItems), tagItems }
  }
  return {
    ...rawPublish,
    cover: normalizeCoverPlan(rawPublish.cover, copy, lockedTitle),
    seriesTag,
    platforms: platforms as PublishPlan['platforms'],
  } as PublishPlan
}

export function normalizeDraft(raw: unknown): RedrawDraft {
  const base = createDefaultDraft()
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return base
  const record = { ...(raw as Partial<RedrawDraft> & Record<string, unknown>) }
  delete record.textSource
  const url = typeof record.url === 'string' ? record.url : ''
  const copy = normalizeCopyItems(record.copy)
  const rawPublish =
    record.publish && typeof record.publish === 'object' && !Array.isArray(record.publish)
      ? (record.publish as Partial<PublishPlan> & Record<string, unknown>)
      : null
  const source =
    record.source && typeof record.source === 'object' && !Array.isArray(record.source) ? record.source : null
  const question = typeof record.question === 'string' ? record.question.trim() : ''
  const publish = rawPublish ? normalizePublishForDraft(rawPublish, copy, source, question || undefined) : null
  const rawCharacterPrompt = typeof record.characterPrompt === 'string' ? record.characterPrompt : ''
  const companionAllowed = resolveCompanionPermission(
    rawCharacterPrompt || (typeof record.characterDescription === 'string' ? record.characterDescription : ''),
  )
  const useCharacterStyle = record.useCharacterStyle === true
  return {
    ...base,
    ...record,
    draftId: typeof record.draftId === 'string' && record.draftId ? record.draftId : base.draftId,
    historyId: typeof record.historyId === 'string' ? record.historyId : '',
    url,
    urlInput: typeof record.urlInput === 'string' ? record.urlInput : url,
    question: typeof record.question === 'string' ? record.question.trim() : '',
    source,
    copy,
    briefs: normalizeBriefs(record.briefs),
    selected: Array.isArray(record.selected) ? record.selected : [],
    warnings: Array.isArray(record.warnings) ? record.warnings : [],
    credit: { ...base.credit, ...(record.credit ?? {}) },
    manualQa: { ...base.manualQa, ...(record.manualQa ?? {}) },
    publish,
    stylePrompt:
      typeof record.stylePrompt === 'string' && record.stylePrompt.trim() ? record.stylePrompt : base.stylePrompt,
    useCharacterStyle,
    // 旧草稿里由角色卡自动套上的 styleOverride 统一迁回默认复古图鉴风格，只有显式开启才保留。
    styleOverride: useCharacterStyle ? normalizeStyleOverride(record.styleOverride) : null,
    seriesPlan:
      record.seriesPlan && typeof record.seriesPlan === 'object' && !Array.isArray(record.seriesPlan)
        ? normalizeSeriesPlan(record.seriesPlan, copy, { companionAllowed })
        : null,
    generation: normalizeGeneration(record.generation),
    briefsCopyBasis: normalizeBriefsCopyBasis(record.briefsCopyBasis),
    briefsGeneratedAt: typeof record.briefsGeneratedAt === 'string' ? record.briefsGeneratedAt : '',
    characterQaFeedback: normalizeQaFeedback(record.characterQaFeedback),
    coverQaFeedback: typeof record.coverQaFeedback === 'string' ? record.coverQaFeedback.trim() : '',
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

export function activeStyleOverride(draft: RedrawDraft): RedrawStyleOverride | null {
  return draft.useCharacterStyle === true ? normalizeStyleOverride(draft.styleOverride) : null
}

export function stylePromptOf(draft: RedrawDraft): string {
  return activeStyleOverride(draft)?.prompt || draft.stylePrompt
}

export function styleReferenceEnabled(draft: RedrawDraft): boolean {
  const override = activeStyleOverride(draft)
  return override ? override.useStyleReference : true
}

export function ensurePublishPlan(draft: RedrawDraft): PublishPlan {
  if (draft.publish) {
    const locked = draft.question?.trim()
    if (locked && draft.publish.cover.title !== locked) {
      return { ...draft.publish, cover: { ...draft.publish.cover, title: locked } }
    }
    return draft.publish
  }
  const lockedTitle = draft.question?.trim() || undefined
  const fallback = fallbackPublishPlan(draft.copy, draft.source, undefined, draft.seriesPlan, lockedTitle)
  return {
    platforms: fallback.platforms,
    cover: lockedTitle ? { ...fallback.cover, title: lockedTitle } : fallback.cover,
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
  const briefItem = panel === 'top' ? brief?.top : brief?.bottom
  return buildPanelPrompt({
    characterPrompt: characterPromptOf(draft),
    characterRefCount: Math.max(1, characterRefCount),
    brief: briefItem?.description ?? '',
    expression: briefItem?.expression,
    action: briefItem?.action,
    gesture: briefItem?.gesture,
    shot: briefItem?.shot,
    composition: briefItem?.composition,
    staging: briefItem?.staging,
    scene: briefItem?.scene,
    landmark: briefItem?.landmark,
    foreground: briefItem?.foreground,
    backgroundDetails: briefItem?.backgroundDetails,
    lighting: briefItem?.lighting,
    palette: briefItem?.palette,
    layers: briefItem?.layers,
    emotionBeat: briefItem?.emotionBeat,
    storyAction: briefItem?.storyAction,
    props: briefItem?.props,
    characterChange: briefItem?.characterChange,
    companion: briefItem?.companion,
    copyText: title,
    feedback: draft.characterQaFeedback?.[copy.index],
    stylePrompt: stylePromptOf(draft),
    styleReference: styleReferenceEnabled(draft),
  })
}

export function promptForCover(draft: RedrawDraft, characterRefCount: number, cover: CoverPlan): string {
  return buildCoverPrompt({
    characterPrompt: characterPromptOf(draft),
    characterRefCount: Math.max(1, characterRefCount),
    title: cover.title,
    expression: cover.expression,
    action: cover.action,
    gesture: cover.gesture,
    props: cover.props,
    composition: cover.composition,
    scene: cover.scene,
    lighting: cover.lighting,
    layers: cover.layers,
    staging: cover.staging,
    emotionBeat: cover.emotionBeat,
    foreground: cover.foreground,
    characterChange: cover.characterChange,
    companion: cover.companion,
    feedback: draft.coverQaFeedback,
    seriesHint: draft.seriesPlan ? formatSeriesPlanForCard(draft.seriesPlan, draft.copy[0]?.index ?? 0) : '',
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
