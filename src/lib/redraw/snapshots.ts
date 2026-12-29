/** 生成快照与过期检测：记录每格/封面的真实提示词与文案/分镜依据，导出优先使用真实提示词。 */

import type { PanelBrief, PanelBriefItem } from './briefs.ts'
import {
  ensurePublishPlan,
  panelSnapshotKey,
  promptForCover,
  promptForPanel,
  type RedrawCopyItem,
  type RedrawDraft,
  type RedrawPanelName,
} from './draft.ts'

export type StaleReason = 'missing' | 'copy' | 'brief' | 'prompt' | 'title'

export interface StaleEvaluation {
  stale: boolean
  reasons: StaleReason[]
  messages: string[]
}

export interface RedrawStaleSummary {
  panels: string[]
  cover: boolean
  publish: boolean
}

export interface ExportPromptResolution {
  prompts: RedrawCopyItem[]
  coverPrompt?: string
  stale: RedrawStaleSummary
  warnings: string[]
}

const REASON_LABELS: Record<StaleReason, string> = {
  missing: '缺少生成快照',
  copy: '文案已修改',
  brief: '分镜已修改',
  prompt: '提示词已变化（角色/风格或提示词模板变动）',
  title: '封面标题已变化',
}

function clean(reasons: StaleReason[]): StaleEvaluation {
  const unique = [...new Set(reasons)]
  return {
    stale: unique.length > 0,
    reasons: unique,
    messages: unique.map((reason) => REASON_LABELS[reason]),
  }
}

function briefSignatureParts(brief: PanelBrief): unknown[] {
  return [
    brief.shot ?? '',
    brief.composition ?? '',
    brief.scene ?? '',
    brief.landmark ?? '',
    brief.foreground ?? '',
    brief.backgroundDetails ?? [],
    brief.lighting ?? '',
    brief.palette ?? '',
    brief.layers ?? '',
    brief.emotionBeat ?? '',
    brief.storyAction ?? '',
    brief.props ?? [],
    brief.characterChange ?? '',
    brief.companion ?? '',
    brief.staging ?? '',
    brief.description,
    brief.expression,
    brief.action,
    brief.gesture,
  ]
}

export function copyBasisOf(item: { top: string; bottom: string }): string {
  return JSON.stringify([item.top, item.bottom])
}

export function briefsCopyBasisOf(copy: RedrawCopyItem[]): Record<number, string> {
  const result: Record<number, string> = {}
  for (const item of copy) result[item.index] = copyBasisOf(item)
  return result
}

/** 文案改动后分镜可能过期：返回需要提示重新生成分镜的卡 index。 */
export function evaluateBriefsStaleness(draft: RedrawDraft): number[] {
  const basis = draft.briefsCopyBasis ?? {}
  const stale: number[] = []
  for (const item of draft.copy) {
    const stored = basis[item.index]
    if (!stored) continue
    if (stored !== copyBasisOf(item)) stale.push(item.index)
  }
  return stale.sort((a, b) => a - b)
}

export function panelBriefSignature(brief: PanelBrief | undefined): string {
  return JSON.stringify(brief ? briefSignatureParts(brief) : null)
}

export function copySignature(copy: RedrawCopyItem[]): string {
  return JSON.stringify([...copy].sort((a, b) => a.index - b.index).map((item) => [item.index, item.top, item.bottom]))
}

export function briefsSignature(briefs: PanelBriefItem[]): string {
  return JSON.stringify(
    [...briefs]
      .sort((a, b) => a.index - b.index)
      .map((item) => [item.index, ...briefSignatureParts(item.top), ...briefSignatureParts(item.bottom)]),
  )
}

export function evaluatePanelStaleness(
  draft: RedrawDraft,
  imageIndex: number,
  panel: RedrawPanelName,
  characterRefCount: number,
): StaleEvaluation {
  const snapshot = draft.generation?.panels[panelSnapshotKey(imageIndex, panel)]
  if (!snapshot) return clean(['missing'])
  const copyItem = draft.copy.find((item) => item.index === imageIndex)
  const briefItem = draft.briefs.find((item) => item.index === imageIndex)
  const brief = panel === 'top' ? briefItem?.top : briefItem?.bottom
  const currentCopy = copyItem ? (panel === 'top' ? copyItem.top : copyItem.bottom) : ''
  const reasons: StaleReason[] = []
  const copyChanged = !copyItem || snapshot.copy !== currentCopy
  const briefChanged = !brief || snapshot.brief !== panelBriefSignature(brief)
  if (copyChanged) reasons.push('copy')
  if (briefChanged) reasons.push('brief')
  if (copyItem && !copyChanged && !briefChanged) {
    const currentPrompt = promptForPanel(draft, characterRefCount, copyItem, briefItem, panel)
    if (snapshot.prompt !== currentPrompt) reasons.push('prompt')
  }
  return clean(reasons)
}

export function evaluateCoverStaleness(draft: RedrawDraft, characterRefCount: number): StaleEvaluation {
  const snapshot = draft.generation?.cover
  if (!snapshot) return clean(['missing'])
  const publish = ensurePublishPlan(draft)
  const reasons: StaleReason[] = []
  const currentPrompt = promptForCover(draft, characterRefCount, publish.cover)
  if (snapshot.prompt !== currentPrompt) reasons.push('prompt')
  if (snapshot.title !== publish.cover.title) reasons.push('title')
  return clean(reasons)
}

export function evaluatePublishStaleness(draft: RedrawDraft): StaleEvaluation {
  if (!draft.publish) return clean([])
  const based = draft.generation?.publishBasedOn
  if (!based) return clean(['missing'])
  const reasons: StaleReason[] = []
  if (based.copy !== copySignature(draft.copy)) reasons.push('copy')
  if (based.brief !== briefsSignature(draft.briefs)) reasons.push('brief')
  return clean(reasons)
}

export interface ResolveExportPromptOptions {
  composedIndexes: number[]
  coverGenerated: boolean
}

/** 导出时优先使用快照里的真实提示词，并为已生成但过期的图片/封面/发布文案生成警告。 */
export function resolveExportPrompts(
  draft: RedrawDraft,
  characterRefCount: number,
  options: ResolveExportPromptOptions,
): ExportPromptResolution {
  const prompts: RedrawCopyItem[] = draft.copy.map((item) => {
    const brief = draft.briefs.find((entry) => entry.index === item.index)
    const topSnapshot = draft.generation?.panels[panelSnapshotKey(item.index, 'top')]
    const bottomSnapshot = draft.generation?.panels[panelSnapshotKey(item.index, 'bottom')]
    return {
      index: item.index,
      top: topSnapshot?.prompt ?? promptForPanel(draft, characterRefCount, item, brief, 'top'),
      bottom: bottomSnapshot?.prompt ?? promptForPanel(draft, characterRefCount, item, brief, 'bottom'),
    }
  })
  const publish = ensurePublishPlan(draft)
  const coverPrompt = draft.generation?.cover?.prompt ?? promptForCover(draft, characterRefCount, publish.cover)

  const stalePanels: string[] = []
  const warnings: string[] = []
  for (const index of options.composedIndexes) {
    for (const panel of ['top', 'bottom'] as const) {
      const evaluation = evaluatePanelStaleness(draft, index, panel, characterRefCount)
      if (!evaluation.stale) continue
      const page = String(index + 1).padStart(2, '0')
      const slot = panel === 'top' ? '上格' : '下格'
      stalePanels.push(`${page}${slot}`)
      warnings.push(`第 ${index + 1} 张${slot}图片已过期：${evaluation.messages.join('、')}`)
    }
  }

  let coverStale = false
  if (options.coverGenerated) {
    const cover = evaluateCoverStaleness(draft, characterRefCount)
    if (cover.stale) {
      coverStale = true
      warnings.push(`封面图片已过期：${cover.messages.join('、')}`)
    }
  }

  let publishStale = false
  if (draft.publish) {
    const publishEvaluation = evaluatePublishStaleness(draft)
    if (publishEvaluation.stale) {
      publishStale = true
      warnings.push(`发布文案/封面方案可能已过期：${publishEvaluation.messages.join('、')}`)
    }
  }

  return {
    prompts,
    coverPrompt,
    stale: { panels: stalePanels, cover: coverStale, publish: publishStale },
    warnings,
  }
}
