/** 双格重绘草稿模型：类型、默认值、旧草稿迁移与由草稿派生提示词/发布兜底。 */

import type { LinkSource } from '../link/types.ts'
import { normalizePanelBrief, type PanelBriefItem } from './briefs.ts'
import { buildCharacterPromptText, buildCoverPrompt, buildPanelPrompt, DEFAULT_STYLE_PROMPT } from './prompt.ts'
import { type CoverPlan, fallbackPublishPlan, type PublishPlan } from './publish.ts'
import { type CharacterMode, generationBlankRatios } from './template.ts'

export interface RedrawCopyItem {
  index: number
  top: string
  bottom: string
}

export type RedrawPanelName = 'top' | 'bottom'

export interface RedrawManualQa {
  copy: boolean
  character: boolean
  leak: boolean
  visual: boolean
  publish: boolean
}

export interface RedrawTextSource {
  title: string
  rawText: string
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

export interface RedrawDraft {
  draftId: string
  historyId: string
  url: string
  urlInput: string
  source: LinkSource | null
  textSource: RedrawTextSource | null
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
  credit: { originalAuthor: string; originalUrl: string; note: string }
  manualQa: RedrawManualQa
  publish: PublishPlan | null
  warnings: string[]
  generation?: RedrawGenerationSnapshots
  updatedAt: string
}

export function createDefaultDraft(): RedrawDraft {
  return {
    draftId: 'redraw:scratch',
    historyId: '',
    url: '',
    urlInput: '',
    source: null,
    textSource: null,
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
    credit: { originalAuthor: '', originalUrl: '', note: '' },
    manualQa: { copy: false, character: false, leak: false, visual: false, publish: false },
    publish: null,
    warnings: [],
    generation: { panels: {} },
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

export function normalizeDraft(raw: unknown): RedrawDraft {
  const base = createDefaultDraft()
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return base
  const record = raw as Partial<RedrawDraft>
  const url = typeof record.url === 'string' ? record.url : ''
  const textSourceRaw =
    record.textSource && typeof record.textSource === 'object' && !Array.isArray(record.textSource)
      ? (record.textSource as unknown as Record<string, unknown>)
      : null
  const textSource: RedrawTextSource | null =
    textSourceRaw && typeof textSourceRaw.rawText === 'string'
      ? {
          title: typeof textSourceRaw.title === 'string' ? textSourceRaw.title : '',
          rawText: textSourceRaw.rawText,
        }
      : null
  return {
    ...base,
    ...record,
    draftId: typeof record.draftId === 'string' && record.draftId ? record.draftId : base.draftId,
    historyId: typeof record.historyId === 'string' ? record.historyId : '',
    url,
    urlInput: typeof record.urlInput === 'string' ? record.urlInput : url,
    source: record.source && typeof record.source === 'object' && !Array.isArray(record.source) ? record.source : null,
    textSource,
    copy: Array.isArray(record.copy) ? record.copy : [],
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
    generation: normalizeGeneration(record.generation),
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
    stylePrompt: draft.stylePrompt,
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
    stylePrompt: draft.stylePrompt,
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
