/** 链接拆解工作流：节点定义、状态推导和连线；draft 是唯一数据源，run 只记录进行中状态。 */
import type { XYPosition } from '@xyflow/react'
import {
  Eye,
  FileText,
  Filter,
  ImagePlus,
  Images,
  Link2,
  LogIn,
  type LucideIcon,
  Replace,
  ScanText,
  Sparkles,
  UserCheck,
} from 'lucide-react'
import type { WorkflowStage } from '../../../components/workflow/WorkflowStage.ts'
import type { WorkflowStatusKey } from '../../../components/workflow/WorkflowStatus.ts'
import { coverTitleOf } from '../../../lib/link/cover-brief.ts'
import { outroEnabled } from '../../../lib/link/outro.ts'
import { coverPlanOf, isDeliverySelected } from '../../../lib/link/plan-layout.ts'
import { isPlanComplete } from '../../../lib/link/plan-state.ts'
import { XHS_PUBLISH_SPEC, xhsContentCardMax } from '../../../lib/link/publish-spec.ts'
import type { LinkDraft, LinkImagePlan } from '../../../lib/link/types.ts'
import { isRoleReplaceReady, platformLabel } from '../../../lib/link/types.ts'
import { computeSampleVersion, roleReplaceVersionOf } from '../../../lib/link/version.ts'

export const LINK_NODE_IDS = [
  'link',
  'login',
  'content',
  'clean',
  'vision',
  'replace',
  'analyze',
  'cover',
  'sample',
  'batch',
  'preview',
] as const

export type LinkNodeId = (typeof LINK_NODE_IDS)[number]
export type LinkNodeRunStatus = 'running' | 'waiting' | 'done' | 'error' | 'aborted'

export interface LinkNodeSubstepDefinition {
  id: string
  label: string
}

export interface LinkNodeHandle {
  target: 'top' | 'left' | 'right' | null
  source: 'bottom' | 'right' | 'left' | null
}

export interface LinkNodeDefinition {
  id: LinkNodeId
  index: number
  title: string
  hint: string
  /** 业务阶段：只决定节点身份色，不影响状态推导 */
  stage: WorkflowStage
  icon: LucideIcon
  position: XYPosition
  handles: LinkNodeHandle
  substeps: LinkNodeSubstepDefinition[]
}

const sub = (id: string, label: string) => ({ id, label })

export const LINK_NODE_DEFINITIONS: Record<LinkNodeId, LinkNodeDefinition> = {
  link: {
    id: 'link',
    index: 1,
    title: '链接解析',
    hint: '小红书 / 抖音链接',
    stage: 'capture',
    icon: Link2,
    position: { x: 0, y: 0 },
    handles: { target: null, source: 'right' },
    substeps: [sub('parse', '提取链接'), sub('platform', '识别平台')],
  },
  login: {
    id: 'login',
    index: 2,
    title: '登录平台',
    hint: '扫码后自动继续',
    stage: 'capture',
    icon: LogIn,
    position: { x: 360, y: 0 },
    handles: { target: 'left', source: 'right' },
    substeps: [sub('check', '检查登录态'), sub('scan', '等待扫码')],
  },
  content: {
    id: 'content',
    index: 3,
    title: '读取内容',
    hint: '标题、作者、互动和配图',
    stage: 'capture',
    icon: FileText,
    position: { x: 720, y: 0 },
    handles: { target: 'left', source: 'bottom' },
    substeps: [sub('metadata', '读取元数据'), sub('media', '准备配图')],
  },
  clean: {
    id: 'clean',
    index: 4,
    title: '清洗归档',
    hint: '去重配图、整理元数据',
    stage: 'analyze',
    icon: Filter,
    position: { x: 720, y: 180 },
    handles: { target: 'top', source: 'left' },
    substeps: [sub('dedupe', '去重'), sub('stats', '归档')],
  },
  vision: {
    id: 'vision',
    index: 5,
    title: '解析图片',
    hint: '逐图 OCR + 文案与画面计划',
    stage: 'analyze',
    icon: ScanText,
    position: { x: 360, y: 180 },
    handles: { target: 'right', source: 'left' },
    substeps: [sub('ocr', '逐图识别'), sub('structure', '整理文案'), sub('plan', '整理画面')],
  },
  replace: {
    id: 'replace',
    index: 6,
    title: '角色替换',
    hint: '可选：把原帖人物替换成角色 IP',
    stage: 'generate',
    icon: Replace,
    position: { x: 0, y: 180 },
    handles: { target: 'right', source: 'bottom' },
    substeps: [sub('ref', '准备角色参考'), sub('generate', '逐张替换')],
  },
  analyze: {
    id: 'analyze',
    index: 7,
    title: '内容拆解',
    hint: '规则摘要 + 模型洞察',
    stage: 'analyze',
    icon: Sparkles,
    position: { x: 0, y: 360 },
    handles: { target: 'top', source: 'right' },
    substeps: [sub('rules', '规则分析'), sub('llm', '模型洞察')],
  },
  cover: {
    id: 'cover',
    index: 8,
    title: '封面文案',
    hint: '默认沿用原标题，可停止后修改',
    stage: 'generate',
    icon: UserCheck,
    position: { x: 360, y: 360 },
    handles: { target: 'left', source: 'right' },
    substeps: [sub('ocr', '识别封面'), sub('brief', '生成文案'), sub('select', '选择标题'), sub('confirm', '确认文案')],
  },
  sample: {
    id: 'sample',
    index: 9,
    title: '样图',
    hint: '自动生成并检查，可停止后确认',
    stage: 'generate',
    icon: ImagePlus,
    position: { x: 720, y: 360 },
    handles: { target: 'left', source: 'bottom' },
    substeps: [sub('plan', '整理画面'), sub('generate', '生成样图'), sub('confirm', '确认样图')],
  },
  batch: {
    id: 'batch',
    index: 10,
    title: '批量生成',
    hint: '按金句卡逐张生成',
    stage: 'generate',
    icon: Images,
    position: { x: 720, y: 540 },
    handles: { target: 'top', source: 'left' },
    substeps: [sub('generate', '逐张生成')],
  },
  preview: {
    id: 'preview',
    index: 11,
    title: '结果预览',
    hint: '自动打开预览，可复制或导出',
    stage: 'deliver',
    icon: Eye,
    position: { x: 360, y: 540 },
    handles: { target: 'right', source: null },
    substeps: [sub('open', '打开预览'), sub('copy', '复制结果')],
  },
}

export interface LinkEdgeDefinition {
  id: string
  source: LinkNodeId
  target: LinkNodeId
  sourceHandle: string
  targetHandle: string
}

function edge(source: LinkNodeId, target: LinkNodeId): LinkEdgeDefinition {
  return {
    id: `e-${source}-${target}`,
    source,
    target,
    sourceHandle: LINK_NODE_DEFINITIONS[source].handles.source ?? 'right',
    targetHandle: LINK_NODE_DEFINITIONS[target].handles.target ?? 'left',
  }
}

/** 显式连线：一条中文生成链路，从链接解析依次走到结果预览。 */
export const LINK_EDGES: LinkEdgeDefinition[] = [
  edge('link', 'login'),
  edge('login', 'content'),
  edge('content', 'clean'),
  edge('clean', 'vision'),
  edge('vision', 'replace'),
  edge('replace', 'analyze'),
  edge('analyze', 'cover'),
  edge('cover', 'sample'),
  edge('sample', 'batch'),
  edge('batch', 'preview'),
]

export const LINK_STATUS_LABEL: Record<WorkflowStatusKey, string> = {
  idle: '待开始',
  pending: '待开始',
  ready: '可运行',
  waiting_human: '等待人工',
  running: '运行中',
  success: '已完成',
  warning: '有警告',
  error: '失败',
  skipped: '已跳过',
  canceled: '已取消',
}

export interface LinkNodeRun {
  status: LinkNodeRunStatus
  substep: string | null
  done: number | null
  total: number | null
  /** 真实进度文案，例如「已接收 320 字 · 6s」 */
  detail: string | null
  error: string | null
  startedAt: number | null
}

export type LinkRunMap = Partial<Record<LinkNodeId, LinkNodeRun>>

export interface LinkNodeSubstep extends LinkNodeSubstepDefinition {
  status: WorkflowStatusKey
  done: number | null
  total: number | null
  detail: string | null
}

export interface LinkNodeView {
  id: LinkNodeId
  definition: LinkNodeDefinition
  status: WorkflowStatusKey
  summary: string
  substeps: LinkNodeSubstep[]
  error: string | null
  progress: { done: number; total: number } | null
  startedAt: number | null
}

export function isConfirmed(draft: LinkDraft): boolean {
  return Boolean(draft.confirmedVersion && draft.confirmedVersion === draft.analysisVersion)
}

export function isPreviewed(draft: LinkDraft): boolean {
  return Boolean(draft.previewedAt)
}

/** 角色替换模式：启用后跳过内容拆解/封面/样图/批量生成，直接交付替换后的原帖图。 */
export function isRoleReplaceMode(draft: LinkDraft): boolean {
  return draft.roleReplace?.enabled === true
}

export function isRoleReplaceComplete(draft: LinkDraft): boolean {
  if (!isRoleReplaceMode(draft) || !draft.source) return false
  const imageUrls = draft.source.imageUrls
  if (imageUrls.length === 0 || draft.imagePlan.length !== imageUrls.length) return false
  const expected = roleReplaceVersionOf({
    contentVersion: draft.contentVersion,
    config: draft.roleReplace,
    imageUrls,
  })
  if (!expected || draft.roleReplaceVersion !== expected) return false
  return draft.imagePlan.every(
    (plan, index) =>
      plan.index === index &&
      plan.sourceIndex === index &&
      plan.role === (index === 0 ? 'cover' : 'page') &&
      isPlanComplete(plan),
  )
}

export function hasStaleAnalysis(draft: LinkDraft): boolean {
  return Boolean(draft.analysis && draft.analysisVersion !== draft.contentVersion)
}

export function isSampleConfirmed(draft: LinkDraft): boolean {
  return Boolean(draft.sampleVersion && draft.confirmedSampleVersion === draft.sampleVersion)
}

/** 封面建议已选中并确认；没有这一步不允许生成样图。 */
export function isCoverConfirmed(draft: LinkDraft): boolean {
  return Boolean(draft.coverBrief && draft.coverVersion && draft.confirmedCoverVersion === draft.coverVersion)
}

/** 封面不在 imageUrls 里（抖音），且还没对当前内容 OCR 过。 */
export function needsCoverOcr(draft: LinkDraft): boolean {
  const source = draft.source
  if (!source?.coverUrl) return false
  if (source.imageUrls.includes(source.coverUrl)) return false
  return draft.coverSource?.ocrVersion !== draft.contentVersion
}

/** 源图槽位中仍为空的索引，用于下载中断后的续传判定。 */
export function missingSourceImageIndexes(draft: Pick<LinkDraft, 'source'>, images: string[]): number[] {
  const urls = draft.source?.imageUrls ?? []
  const missing: number[] = []
  for (let index = 0; index < urls.length; index += 1) {
    if (!images[index]) missing.push(index)
  }
  return missing
}

/** 单张看效果：内容已确认且封面已确认，不要求样图已确认。 */
export function canGenerateSingleImage(draft: LinkDraft): boolean {
  return Boolean(draft.noteContent && isConfirmed(draft) && isCoverConfirmed(draft) && !hasStaleAnalysis(draft))
}

/** 当前已勾选内容卡片引用的事实 id，用于重建卡片计划后恢复交付勾选。 */
export function selectedFactIdsOf(plans: LinkImagePlan[]): Set<string> {
  return new Set(
    plans
      .filter((plan) => plan.role === 'page' && isDeliverySelected(plan))
      .flatMap(
        (plan) => plan.structure?.panels.flatMap((panel) => (panel.source?.factId ? [panel.source.factId] : [])) ?? [],
      ),
  )
}

/** 有可匹配事实时严格按旧勾选恢复，并截断到交付上限；全部对不上时保留传入计划的默认勾选。 */
export function applyDeliveryFactSelection(
  plans: LinkImagePlan[],
  selectedFactIds: Set<string>,
  contentCardMax = xhsContentCardMax(false),
): LinkImagePlan[] {
  if (selectedFactIds.size === 0) return plans
  const matched = plans.some(
    (plan) =>
      plan.role === 'page' &&
      plan.structure?.panels.some((panel) => panel.source?.factId && selectedFactIds.has(panel.source.factId)),
  )
  if (!matched) return plans
  let selectedPages = 0
  return plans.map((plan) => {
    if (plan.role !== 'page') return plan
    const selectedByFact =
      plan.structure?.panels.some((panel) => panel.source?.factId && selectedFactIds.has(panel.source.factId)) ?? false
    if (!selectedByFact || selectedPages >= contentCardMax) return { ...plan, deliverySelected: false }
    selectedPages += 1
    return { ...plan, deliverySelected: true }
  })
}

export function hasSampleImage(draft: LinkDraft): boolean {
  const cover = coverPlanOf(draft.imagePlan)
  return Boolean(cover && (cover.status === 'sample' || cover.status === 'done'))
}

/** 封面、文案确认、样图存在、版本一致全部满足才算有效样图确认。 */
export function hasValidSampleConfirmation(draft: LinkDraft): boolean {
  if (!isConfirmed(draft) || !isCoverConfirmed(draft) || !hasSampleImage(draft)) return false
  const version = draft.sampleVersion
  if (!version || draft.confirmedSampleVersion !== version) return false
  const expected = computeSampleVersion(draft)
  return Boolean(expected && expected === version)
}

/** 样图节点快捷确认按钮：样图已生成、封面已确认、版本一致且尚未确认。 */
export function canConfirmSampleFromNode(draft: LinkDraft): boolean {
  if (!hasSampleImage(draft) || !isCoverConfirmed(draft) || hasValidSampleConfirmation(draft)) return false
  const version = draft.sampleVersion
  const expected = computeSampleVersion(draft)
  return Boolean(version && expected && version === expected)
}

export interface UnfinishedDeliveryTargets {
  /** 封面仍需补生成 */
  cover: boolean
  /** 已勾选但未完成且当前没有在生成中的内容卡片 */
  pages: LinkImagePlan[]
  total: number
}

/** 可继续生成的目标：未开始、失败、被停止、刷新中断后的空闲页都会在这里。 */
export function unfinishedDeliveryTargets(draft: LinkDraft): UnfinishedDeliveryTargets {
  const pages = deliveryPagePlans(draft).filter((plan) => !isPlanComplete(plan) && plan.status !== 'generating')
  const cover = coverPlanOf(draft.imagePlan)
  const coverUnfinished = Boolean(cover && !isPlanComplete(cover))
  return {
    cover: coverUnfinished,
    pages,
    total: pages.length + (coverUnfinished ? 1 : 0),
  }
}

export interface DeliveryProgress {
  done: number
  total: number
  missing: number
  failed: number
  generating: number
  complete: boolean
}

/** 交付进度：封面固定计入，内容页只统计已勾选交付的卡片。 */
export function deliveryProgress(draft: LinkDraft): DeliveryProgress {
  const cover = coverPlanOf(draft.imagePlan)
  const plans = [...(cover ? [cover] : []), ...deliveryPagePlans(draft)]
  const done = plans.filter((plan) => isPlanComplete(plan)).length
  const failed = plans.filter((plan) => plan.status === 'error').length
  const generating = plans.filter((plan) => plan.status === 'generating').length
  return {
    done,
    total: plans.length,
    missing: plans.length - done,
    failed,
    generating,
    complete: plans.length > 0 && done === plans.length,
  }
}

export interface DeliveryExportState extends DeliveryProgress {
  ready: boolean
  reason: string | null
}

/** 预览/导出门禁：已选交付全部生成完成且没有进行中的任务才可导出。 */
export function deliveryExportState(draft: LinkDraft): DeliveryExportState {
  const progress = deliveryProgress(draft)
  const withOutro = outroEnabled(draft)
  let reason: string | null = null
  if (progress.total === 0) reason = '还没有生成计划'
  else if (progress.generating > 0) reason = `还有 ${progress.generating} 张正在生成`
  else if (progress.failed > 0) reason = `有 ${progress.failed} 张生成失败`
  else if (!progress.complete) reason = `还有 ${progress.missing} 张未生成`
  else if (progress.total + (withOutro ? 1 : 0) > XHS_PUBLISH_SPEC.imageMax) {
    reason = withOutro
      ? `小红书单篇最多 ${XHS_PUBLISH_SPEC.imageMax} 张图片，附加收尾图后请取消 1 张内容卡片`
      : `小红书单篇最多 ${XHS_PUBLISH_SPEC.imageMax} 张图片，当前已选 ${progress.total} 张，请取消多余卡片`
  }
  return { ...progress, ready: reason === null, reason }
}

/** 批量生成按钮与 runBatch 共用同一套门禁与原因说明。 */
export function batchReadiness(draft: LinkDraft): { ready: boolean; reason: string | null; targets: LinkImagePlan[] } {
  const targets = selectedGenerationTargets(draft).continuePages
  if (!isConfirmed(draft)) return { ready: false, reason: '先确认文案，再批量生成', targets: [] }
  if (!isCoverConfirmed(draft)) return { ready: false, reason: '先确认封面，再批量生成', targets: [] }
  if (hasStaleAnalysis(draft)) return { ready: false, reason: '分析已过期，请重新分析', targets: [] }
  if (!hasValidSampleConfirmation(draft)) {
    return {
      ready: false,
      reason:
        draft.sampleCheck && !draft.sampleCheck.matched
          ? '样图文字校对未通过，请处理后再批量生成'
          : '先确认样图，再批量生成',
      targets: [],
    }
  }
  const contentCardMax = xhsContentCardMax(outroEnabled(draft))
  if (deliveryPagePlans(draft).length > contentCardMax) {
    return { ready: false, reason: `已选内容卡片超过 ${contentCardMax} 张上限`, targets: [] }
  }
  if (targets.length === 0) return { ready: false, reason: '没有待继续生成的内容卡片', targets: [] }
  return { ready: true, reason: null, targets }
}

export function deliveryPagePlans(draft: LinkDraft): LinkImagePlan[] {
  return draft.imagePlan.filter((plan) => plan.role === 'page' && isDeliverySelected(plan))
}

export function generationProgress(draft: LinkDraft): { done: number; total: number } {
  const plans = deliveryPagePlans(draft)
  return {
    done: plans.filter((plan) => isPlanComplete(plan)).length,
    total: plans.length,
  }
}

export function canRunNode(id: LinkNodeId, draft: LinkDraft): boolean {
  switch (id) {
    case 'link':
      return Boolean(draft.url)
    case 'login':
    case 'content':
      return Boolean(draft.platform)
    case 'clean':
      return Boolean(draft.source)
    case 'vision':
      return Boolean(draft.source && draft.source.imageUrls.length > 0)
    case 'replace':
      return Boolean(
        draft.roleReplace &&
          isRoleReplaceReady(draft.roleReplace) &&
          draft.source &&
          draft.source.imageUrls.length > 0 &&
          draft.noteContent,
      )
    case 'analyze':
      return Boolean(draft.noteContent || draft.source)
    case 'cover':
      return Boolean(draft.noteContent && (draft.analysis || draft.source))
    case 'sample':
      return Boolean(draft.noteContent && isConfirmed(draft) && isCoverConfirmed(draft))
    case 'batch':
      return hasValidSampleConfirmation(draft)
    case 'preview':
      if (isRoleReplaceMode(draft)) return isRoleReplaceComplete(draft)
      return Boolean(draft.analysis) && isConfirmed(draft) && !hasStaleAnalysis(draft)
  }
}

export type LinkNextAction = 'vision' | 'analyze' | 'cover' | 'sample' | 'batch' | 'replace'

export type LinkNextStep =
  | { kind: 'action'; action: LinkNextAction; node: LinkNodeId }
  | { kind: 'wait'; node: LinkNodeId; message: string }
  | { kind: 'done' }

/**
 * 「开始」和「继续」共用的下一步判定：只按 draft 当前的缺口给一个动作，
 * 遇到需要人工判断的地方返回 wait。调用方每执行一步都要重新读 draft，
 * 避免和 downloadSourceImages / runVision 内部已有的自动串接重复执行。
 */
export function nextLinkStep(draft: LinkDraft): LinkNextStep {
  if (!draft.source) {
    return { kind: 'wait', node: 'link', message: '先粘贴链接并开始抓取' }
  }
  if (!draft.noteContent) {
    if (draft.source.imageUrls.length > 0) return { kind: 'action', action: 'vision', node: 'vision' }
    return { kind: 'wait', node: 'content', message: '没有可解析的配图，请重新抓取或检查链接' }
  }
  if (isRoleReplaceMode(draft)) {
    if (!isRoleReplaceReady(draft.roleReplace)) {
      return { kind: 'wait', node: 'replace', message: '先选择角色卡和参考图，再开始替换' }
    }
    if (!isRoleReplaceComplete(draft)) {
      if (draft.imagePlan.some((plan) => plan.status === 'error')) {
        return { kind: 'wait', node: 'replace', message: '有图片替换失败，检查后重试' }
      }
      return { kind: 'action', action: 'replace', node: 'replace' }
    }
    if (!isPreviewed(draft)) {
      return { kind: 'wait', node: 'preview', message: '替换完成，打开预览' }
    }
    return { kind: 'done' }
  }
  if (!draft.analysis || hasStaleAnalysis(draft)) {
    return { kind: 'action', action: 'analyze', node: 'analyze' }
  }
  if (!draft.coverBrief) {
    return { kind: 'action', action: 'cover', node: 'cover' }
  }
  if (!isConfirmed(draft) || !isCoverConfirmed(draft)) {
    const message =
      !isConfirmed(draft) && !isCoverConfirmed(draft)
        ? '确认封面和文案后再生成'
        : !isConfirmed(draft)
          ? '确认文案后再生成'
          : '选一条封面标题，或不选标题后确认'
    return { kind: 'wait', node: 'cover', message }
  }
  if (!hasSampleImage(draft)) {
    if (coverPlanOf(draft.imagePlan)?.status === 'error') {
      return { kind: 'wait', node: 'sample', message: '样图生成失败，检查后重新生成' }
    }
    return { kind: 'action', action: 'sample', node: 'sample' }
  }
  if (!hasValidSampleConfirmation(draft)) {
    return { kind: 'wait', node: 'sample', message: '样图已生成，确认后再批量生成' }
  }
  const selectedPages = deliveryPagePlans(draft)
  if (selectedPages.some((plan) => !isPlanComplete(plan))) {
    if (selectedPages.some((plan) => plan.status === 'error')) {
      return { kind: 'wait', node: 'batch', message: '选中的内容图生成失败，检查后重新批量生成' }
    }
    return { kind: 'action', action: 'batch', node: 'batch' }
  }
  if (!isPreviewed(draft)) {
    return { kind: 'wait', node: 'preview', message: '所有图片已生成，打开预览' }
  }
  return { kind: 'done' }
}

function hasDoneData(id: LinkNodeId, draft: LinkDraft): boolean {
  switch (id) {
    case 'link':
      return Boolean(draft.url && draft.platform)
    case 'login':
      return Boolean(draft.source)
    case 'content':
      return Boolean(draft.source)
    case 'clean':
      return Boolean(draft.source)
    case 'vision':
      return Boolean(draft.noteContent)
    case 'replace':
      return isRoleReplaceComplete(draft)
    case 'analyze':
      return Boolean(draft.analysis)
    case 'cover':
      return isCoverConfirmed(draft) && isConfirmed(draft)
    case 'sample':
      return hasSampleImage(draft)
    case 'batch':
      return hasValidSampleConfirmation(draft) && deliveryPagePlans(draft).every((plan) => isPlanComplete(plan))
    case 'preview':
      return Boolean(draft.previewedAt)
  }
}

function summaryOf(id: LinkNodeId, draft: LinkDraft): string {
  const source = draft.source
  const replaceMode = isRoleReplaceMode(draft)
  switch (id) {
    case 'link':
      if (!draft.url) return '粘贴链接开始'
      return `${platformLabel(draft.platform)} · ${draft.url.replace(/^https?:\/\//, '').slice(0, 36)}`
    case 'login':
      if (source) return '已登录'
      return draft.platform ? '等待扫码' : '等待链接'
    case 'content':
      return source ? `${source.author || '未知作者'} · ${source.title || '未命名'}` : '等待读取'
    case 'clean':
      if (!source) return '等待清洗'
      return `${source.imageUrls.length} 张图 · ${source.tags.length} 个标签`
    case 'vision':
      if (!draft.noteContent) return '等待解析'
      return `${draft.noteContent.images.length} 张图 · ${draft.noteContent.segments.length} 段文案`
    case 'replace': {
      if (!replaceMode) return '未启用'
      if (!isRoleReplaceReady(draft.roleReplace)) return '选择角色卡和参考图'
      if (isRoleReplaceComplete(draft)) return `已替换 ${draft.imagePlan.length} 张`
      const done = draft.imagePlan.filter((plan) => isPlanComplete(plan)).length
      const total = draft.imagePlan.length || (source?.imageUrls.length ?? 0)
      if (draft.imagePlan.some((plan) => plan.status === 'error')) return `已替换 ${done}/${total} 张 · 有失败`
      return done > 0 ? `已替换 ${done}/${total} 张` : '等待替换'
    }
    case 'analyze': {
      if (replaceMode) return '角色替换模式已跳过'
      if (!draft.analysis) return '等待分析'
      return `${draft.analysis.insights.length} 条观察`
    }
    case 'cover': {
      if (replaceMode) return '角色替换模式已跳过'
      const brief = draft.coverBrief
      if (hasStaleAnalysis(draft)) return '分析已过期，重新分析'
      if (!brief) return draft.analysis ? '等待生成标题' : '等待分析'
      if (!isConfirmed(draft)) return isCoverConfirmed(draft) ? '待确认文案' : '待确认文案和封面'
      if (!isCoverConfirmed(draft)) return '选标题或沿用原标题'
      const title = coverTitleOf(brief)
      return title ? `已确认：${title.slice(0, 16)}` : '已确认：沿用原标题'
    }
    case 'sample': {
      if (replaceMode) return '角色替换模式已跳过'
      if (!hasSampleImage(draft)) {
        return coverPlanOf(draft.imagePlan)?.status === 'error' ? '样图生成失败，请重试' : '等待生成'
      }
      return hasValidSampleConfirmation(draft) ? '已确认样图' : '等待确认'
    }
    case 'batch': {
      if (replaceMode) return '角色替换模式已跳过'
      const generation = generationProgress(draft)
      const selected = deliveryPagePlans(draft)
      const failed = selected.filter((plan) => plan.status === 'error').length
      const generating = selected.filter((plan) => plan.status === 'generating').length
      const suffix = generating > 0 ? `${generating} 张生成中` : failed > 0 ? `${failed} 失败` : '0 失败'
      return `${generation.done}/${generation.total} 张 · ${suffix}`
    }
    case 'preview': {
      const progress = deliveryProgress(draft)
      const outroSuffix = outroEnabled(draft) ? ' · 含收尾图' : ''
      if (!progress.complete) {
        if (progress.failed > 0) return `有 ${progress.failed} 张生成失败${outroSuffix}`
        if (progress.generating > 0) return `${progress.done}/${progress.total} 张 · 生成中${outroSuffix}`
        return `${progress.done}/${progress.total} 张 · 还有 ${progress.missing} 张未完成${outroSuffix}`
      }
      if (draft.previewedAt) return `已打开预览${outroSuffix}`
      if (replaceMode) return `替换结果已就绪，打开预览${outroSuffix}`
      return isConfirmed(draft) ? `结果已就绪，打开预览${outroSuffix}` : '等待确认'
    }
  }
}

function nodeStatus(id: LinkNodeId, draft: LinkDraft, run: LinkNodeRun | undefined): WorkflowStatusKey {
  if (run?.status === 'running') return 'running'
  if (run?.status === 'waiting') return 'waiting_human'
  if (run?.status === 'error') return 'error'
  if (run?.status === 'aborted') return canRunNode(id, draft) ? 'ready' : 'idle'

  const replaceMode = isRoleReplaceMode(draft)
  if (replaceMode && (id === 'analyze' || id === 'cover' || id === 'sample' || id === 'batch')) return 'skipped'
  if (!replaceMode && id === 'replace') return 'skipped'

  const done = hasDoneData(id, draft)
  const stale = hasStaleAnalysis(draft)

  if (id === 'replace') {
    if (isRoleReplaceComplete(draft)) return 'success'
    if (draft.imagePlan.some((plan) => plan.status === 'error')) return 'error'
    return canRunNode(id, draft) ? 'ready' : 'idle'
  }
  if (id === 'preview') {
    if (replaceMode) {
      const complete = isRoleReplaceComplete(draft)
      if (draft.previewedAt) return complete ? 'success' : 'warning'
      return complete ? 'ready' : 'idle'
    }
    const progress = deliveryProgress(draft)
    if (draft.previewedAt) return stale ? 'warning' : progress.complete ? 'success' : 'ready'
    return canRunNode(id, draft) ? 'ready' : 'idle'
  }
  if (id === 'analyze') {
    if (done) return stale ? 'warning' : 'success'
    return canRunNode(id, draft) ? 'ready' : 'idle'
  }
  if (id === 'cover') {
    if (hasStaleAnalysis(draft)) return isConfirmed(draft) ? 'warning' : 'ready'
    if (!draft.coverBrief) return canRunNode(id, draft) ? 'ready' : 'idle'
    if (isConfirmed(draft)) return isCoverConfirmed(draft) ? 'success' : 'waiting_human'
    return 'waiting_human'
  }
  if (id === 'sample') {
    if (!hasSampleImage(draft)) {
      if (coverPlanOf(draft.imagePlan)?.status === 'error') return 'error'
      return canRunNode(id, draft) ? 'ready' : 'idle'
    }
    return hasValidSampleConfirmation(draft) ? 'success' : 'waiting_human'
  }
  if (id === 'batch') {
    if (deliveryPagePlans(draft).some((plan) => plan.status === 'error')) return 'error'
    if (done) return 'success'
    return canRunNode(id, draft) ? 'ready' : 'idle'
  }
  if (id === 'content' && draft.source && /安全限制|访问频繁|异常访问/.test(draft.source.title)) {
    return 'warning'
  }
  if (done) return 'success'
  return canRunNode(id, draft) ? 'ready' : 'idle'
}

function substepStatus(
  node: LinkNodeDefinition,
  substepIndex: number,
  run: LinkNodeRun | undefined,
  nodeStatusValue: WorkflowStatusKey,
): WorkflowStatusKey {
  if (!run) return 'pending'
  if (run.status === 'done' || nodeStatusValue === 'success') return 'success'
  if (run.status === 'error') {
    const current = node.substeps.findIndex((item) => item.id === run.substep)
    if (current < 0) return substepIndex === 0 ? 'error' : 'pending'
    if (substepIndex <= current) return substepIndex === current ? 'error' : 'success'
    return 'pending'
  }
  if (run.status === 'aborted') return 'canceled'
  if (run.status === 'waiting') return substepIndex === 0 ? 'success' : 'waiting_human'
  if (run.status === 'running') {
    const current = node.substeps.findIndex((item) => item.id === run.substep)
    if (current < 0) return substepIndex === 0 ? 'running' : 'pending'
    if (substepIndex < current) return 'success'
    if (substepIndex === current) return 'running'
    return 'pending'
  }
  return 'pending'
}

function nodeError(id: LinkNodeId, draft: LinkDraft, run: LinkNodeRun | undefined): string | null {
  if (run?.status === 'error') return run.error ?? '运行失败'
  if (id === 'replace') {
    const failed = draft.imagePlan.filter((plan) => plan.status === 'error')
    if (failed.length > 0) return failed.find((plan) => plan.error)?.error ?? `有 ${failed.length} 张图片替换失败`
  }
  if (id === 'sample') {
    const cover = coverPlanOf(draft.imagePlan)
    if (cover?.status === 'error' && !hasSampleImage(draft)) return cover.error ?? '样图生成失败，请重新生成'
  }
  if (id === 'batch') {
    const failed = deliveryPagePlans(draft).filter((plan) => plan.status === 'error')
    if (failed.length > 0) return failed.find((plan) => plan.error)?.error ?? `有 ${failed.length} 张内容卡片生成失败`
  }
  return null
}

export function deriveLinkNodes(input: { draft: LinkDraft; run: LinkRunMap }): LinkNodeView[] {
  return LINK_NODE_IDS.map((id) => {
    const definition = LINK_NODE_DEFINITIONS[id]
    const run = input.run[id]
    const status = nodeStatus(id, input.draft, run)
    const progress =
      run && run.done !== null && run.total !== null && run.total > 0 ? { done: run.done, total: run.total } : null
    return {
      id,
      definition,
      status,
      summary: summaryOf(id, input.draft),
      substeps: definition.substeps.map((item, index) => ({
        ...item,
        status: substepStatus(definition, index, run, status),
        done: run?.done ?? null,
        total: run?.total ?? null,
        detail: run?.substep === item.id ? (run.detail ?? null) : null,
      })),
      error: nodeError(id, input.draft, run),
      progress,
      startedAt: run?.startedAt ?? null,
    }
  })
}

/** 打开历史项目时默认选中的节点：优先暴露错误，再是警告、等待人工、可运行。 */
export function defaultSelectedNodeId(nodes: LinkNodeView[]): LinkNodeId {
  const target =
    nodes.find((node) => node.status === 'error') ??
    nodes.find((node) => node.status === 'warning') ??
    nodes.find((node) => node.status === 'waiting_human') ??
    nodes.find((node) => node.status === 'ready') ??
    nodes[0]
  return target?.id ?? 'link'
}

/** 错误条「去处理」优先定位到实际处于 error 状态的节点。 */
export function errorNodeId(nodes: LinkNodeView[]): LinkNodeId | null {
  return nodes.find((node) => node.status === 'error')?.id ?? null
}

/** 预览按钮是否应禁用，供 LinksPage 和 inspector preview 节点共享。 */
export function previewDisabledFor(draft: LinkDraft): boolean {
  if (isRoleReplaceMode(draft)) return !isRoleReplaceComplete(draft)
  return !isConfirmed(draft) || hasStaleAnalysis(draft)
}

export type LinkAutoAction = LinkNextAction | 'confirm-analysis' | 'confirm-cover' | 'preview'

export type LinkAutoStep =
  | { kind: 'action'; action: LinkAutoAction; node: LinkNodeId }
  | { kind: 'wait'; node: LinkNodeId; message: string }
  | { kind: 'done' }

export interface SelectedGenerationTargets {
  /** 当前勾选但未完成的内容卡片（idle / 失败），继续生成时处理。 */
  continuePages: LinkImagePlan[]
  /** 已有样图或生成失败的封面样图，重新生成时处理。 */
  regenerateCover: boolean
  /** 当前勾选且已完成 / 失败的内容卡片，重新生成时处理；未勾选与 idle 不参与。 */
  regeneratePages: LinkImagePlan[]
}

export function selectedGenerationTargets(draft: LinkDraft): SelectedGenerationTargets {
  const pages = deliveryPagePlans(draft)
  const cover = coverPlanOf(draft.imagePlan)
  return {
    continuePages: pages.filter((plan) => !isPlanComplete(plan) && plan.status !== 'generating'),
    regenerateCover: Boolean(cover && (hasSampleImage(draft) || cover.status === 'error' || cover.imageId !== null)),
    regeneratePages: pages.filter((plan) => plan.status === 'done' || plan.status === 'error'),
  }
}

/** 顶部/批量节点「继续生成」可用：自动流程还有步骤，或存在可恢复生成的目标。 */
export function canContinueGeneration(draft: LinkDraft): boolean {
  const step = nextAutoLinkStep(draft)
  if (step.kind === 'action') return true
  const readiness = batchReadiness(draft)
  return step.kind === 'wait' && step.node === 'batch' && readiness.ready
}

/** 顶部/批量节点「重新生成」只重做已选且已完成/失败的内容卡片，必须有有效样图确认。 */
export function canRegenerateSelection(draft: LinkDraft): boolean {
  if (!canGenerateSingleImage(draft) || hasStaleAnalysis(draft)) return false
  if (!hasValidSampleConfirmation(draft)) return false
  return selectedGenerationTargets(draft).regeneratePages.length > 0
}

/**
 * 自动生成模式下一步：在手动门禁处使用当前编辑值自动确认并继续，
 * 只有真实失败（生成错误、样图校对不通过、需登录/缺素材）才返回 wait。
 */
export function nextAutoLinkStep(draft: LinkDraft): LinkAutoStep {
  const step = nextLinkStep(draft)
  if (step.kind === 'action' || step.kind === 'done') return step
  if (step.node === 'cover') {
    if (!isConfirmed(draft)) return { kind: 'action', action: 'confirm-analysis', node: 'cover' }
    if (!isCoverConfirmed(draft)) return { kind: 'action', action: 'confirm-cover', node: 'cover' }
    return step
  }
  if (step.node === 'sample') {
    if (!hasSampleImage(draft)) return step
    if (!draft.sampleCheck) {
      return { kind: 'wait', node: 'sample', message: '样图已生成，请检查并确认样图' }
    }
    if (!draft.sampleCheck.matched) {
      return { kind: 'wait', node: 'sample', message: '样图文字校对未通过，请检查后继续生成' }
    }
    const expectedSampleVersion = computeSampleVersion(draft)
    if (!draft.sampleVersion || expectedSampleVersion !== draft.sampleVersion) {
      return { kind: 'action', action: 'sample', node: 'sample' }
    }
    // 样图生成后必须等用户判断，不再自动确认并跳过批量前的人工确认。
    return { kind: 'wait', node: 'sample', message: '样图已生成，请在样图节点确认后继续' }
  }
  if (step.node === 'preview') return { kind: 'action', action: 'preview', node: 'preview' }
  return step
}
