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

export interface RedrawDraft {
  draftId: string
  historyId: string
  url: string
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
  credit: { originalAuthor: string; originalUrl: string; note: string }
  manualQa: RedrawManualQa
  publish: PublishPlan | null
  warnings: string[]
  updatedAt: string
}

export function createDefaultDraft(): RedrawDraft {
  return {
    draftId: 'redraw:scratch',
    historyId: '',
    url: '',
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
    credit: { originalAuthor: '', originalUrl: '', note: '' },
    manualQa: { copy: false, character: false, leak: false, visual: false, publish: false },
    publish: null,
    warnings: [],
    updatedAt: new Date().toISOString(),
  }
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
  return {
    ...base,
    ...record,
    draftId: typeof record.draftId === 'string' && record.draftId ? record.draftId : base.draftId,
    historyId: typeof record.historyId === 'string' ? record.historyId : '',
    url: typeof record.url === 'string' ? record.url : '',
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
