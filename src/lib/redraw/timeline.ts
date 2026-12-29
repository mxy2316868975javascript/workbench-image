/** 双格工作流 8 步进度时间轴：根据 workflow 状态派生当前步骤、状态与进度比例。 */

import type { PanelBriefItem } from './briefs.ts'
import type { ComposeQa } from './compose.ts'
import type { RedrawCopyItem, RedrawManualQa } from './draft.ts'
import type { RedrawHistorySummary } from './history.ts'
import type { PublishPlan } from './publish.ts'

export type RedrawTimelineStepId = 'source' | 'copy' | 'character' | 'style' | 'publish' | 'generate' | 'qa' | 'export'

export interface RedrawTimelineStepDef {
  id: RedrawTimelineStepId
  step: string
  label: string
  cardId: string
}

export const REDRAW_TIMELINE_STEPS: RedrawTimelineStepDef[] = [
  { id: 'source', step: '01', label: '内容来源', cardId: 'rdx-step-source' },
  { id: 'copy', step: '02', label: '文案分镜', cardId: 'rdx-step-copy' },
  { id: 'character', step: '03', label: '形象', cardId: 'rdx-step-character' },
  { id: 'style', step: '04', label: '风格模板', cardId: 'rdx-step-style' },
  { id: 'publish', step: '05', label: '发布文案', cardId: 'rdx-step-publish' },
  { id: 'generate', step: '06', label: '生成', cardId: 'rdx-step-generate' },
  { id: 'qa', step: '07', label: '质检', cardId: 'rdx-step-qa' },
  { id: 'export', step: '08', label: '导出', cardId: 'rdx-step-export' },
]

export type RedrawTimelineStatus = 'done' | 'active' | 'busy' | 'pending'

export interface RedrawTimelineStep extends RedrawTimelineStepDef {
  status: RedrawTimelineStatus
  detail: string
}

export interface RedrawTimelineState {
  steps: RedrawTimelineStep[]
  activeId: RedrawTimelineStepId
  activeIndex: number
  progress: number
  allDone: boolean
}

export interface RedrawTimelineInput {
  parsing: boolean
  ocrBusy: boolean
  briefBusy: boolean
  characterLoading: boolean
  publishBusy: boolean
  tagBusy: boolean
  generating: boolean
  generatingDone: number
  generatingTotal: number
  composing: boolean
  exporting: boolean
  /** 一句话起稿的输入原句；链接来源任务为空 */
  question?: string
  copy: RedrawCopyItem[]
  briefs: PanelBriefItem[]
  characterRefs: string[]
  stylePrompt: string
  publish: PublishPlan | null
  manualQa: RedrawManualQa
  composed: Record<number, string>
  composedQa: Record<number, ComposeQa>
  history: RedrawHistorySummary[]
  historyId: string
}

function busyStep(input: RedrawTimelineInput, briefsReady: boolean): { index: number; detail: string } | null {
  const total = input.copy.length
  if (input.parsing || input.ocrBusy || input.briefBusy) {
    if (total === 0) return { index: 0, detail: input.parsing ? '解析中…' : '处理中…' }
    if (!briefsReady) return { index: 1, detail: '生成分镜中…' }
    if (input.publishBusy) return { index: 4, detail: '生成发布文案…' }
    return { index: 1, detail: '生成文案中…' }
  }
  if (input.characterLoading) return { index: 2, detail: '加载形象…' }
  if (input.publishBusy || input.tagBusy) return { index: 4, detail: input.tagBusy ? '优化标签中…' : '生成发布文案…' }
  if (input.generating) {
    const totalSlots = Math.max(input.generatingTotal, 0)
    return {
      index: 5,
      detail: totalSlots > 0 ? `${input.generatingDone}/${totalSlots} 格生成中…` : '生成中…',
    }
  }
  if (input.composing) return { index: 6, detail: '合成与 QA 检查中…' }
  if (input.exporting) return { index: 7, detail: '打包导出中…' }
  return null
}

export function deriveRedrawTimeline(input: RedrawTimelineInput): RedrawTimelineState {
  const total = input.copy.length
  const briefsReady = total > 0 && input.copy.every((item) => input.briefs.some((brief) => brief.index === item.index))
  const hasCharacter = input.characterRefs.length > 0
  const styleReady = input.stylePrompt.trim().length > 0
  const hasPublish = Boolean(input.publish)
  const composedCount = input.copy.filter((item) => Boolean(input.composed[item.index])).length
  const manualChecks = [
    input.manualQa.copy,
    input.manualQa.character,
    input.manualQa.leak,
    input.manualQa.visual,
    input.manualQa.publish,
  ].filter(Boolean).length
  const autoIssues =
    composedCount > 0 &&
    input.copy.some((item) => {
      const qa = input.composedQa[item.index]
      return Boolean(qa && qa.issues.length > 0)
    })
  const qaDone = composedCount > 0 && !autoIssues && manualChecks >= 5
  const lastExport = input.history.find((item) => item.id === input.historyId)?.lastExport ?? null
  const exported = Boolean(lastExport?.filename)

  const doneFlags = [total > 0, briefsReady, hasCharacter, styleReady, hasPublish, composedCount > 0, qaDone, exported]

  const details = [
    total > 0 ? (input.question?.trim() ? '来自一句话' : '已获取内容') : '待输入链接',
    total > 0 ? `${total} 组文案` : '待解析',
    hasCharacter ? '已选形象' : '待选择',
    styleReady ? '固定模板' : '待设置',
    hasPublish ? '9 平台' : '待生成',
    total > 0 ? `${composedCount}/${total} 张已合成` : '待生成',
    composedCount === 0 ? '待质检' : autoIssues ? '自动 QA 有问题' : `人工 ${manualChecks}/5`,
    exported ? '已导出' : '待导出',
  ]

  const busy = busyStep(input, briefsReady)
  let activeIndex: number
  let allDone = false
  const steps: RedrawTimelineStep[] = []

  if (busy) {
    activeIndex = busy.index
    for (const [index, def] of REDRAW_TIMELINE_STEPS.entries()) {
      let status: RedrawTimelineStatus = 'pending'
      if (index === activeIndex) status = 'busy'
      else if (index < activeIndex && doneFlags[index]) status = 'done'
      steps.push({
        ...def,
        status,
        detail: index === activeIndex ? busy.detail : (details[index] ?? ''),
      })
    }
  } else {
    const firstIncomplete = doneFlags.findIndex((flag) => !flag)
    allDone = firstIncomplete === -1
    activeIndex = allDone ? REDRAW_TIMELINE_STEPS.length - 1 : firstIncomplete
    for (const [index, def] of REDRAW_TIMELINE_STEPS.entries()) {
      let status: RedrawTimelineStatus = 'pending'
      if (allDone) status = 'done'
      else if (index < activeIndex) status = 'done'
      else if (index === activeIndex) status = 'active'
      steps.push({ ...def, status, detail: details[index] ?? '' })
    }
  }

  const progress = allDone ? 1 : activeIndex / (REDRAW_TIMELINE_STEPS.length - 1)
  const active = REDRAW_TIMELINE_STEPS[activeIndex] ?? REDRAW_TIMELINE_STEPS[0]
  return {
    steps,
    activeId: (active as RedrawTimelineStepDef).id,
    activeIndex,
    progress,
    allDone,
  }
}
