/** 内容增长工作流：8 个固定节点、状态推导和下一步判定；draft 是唯一业务数据源。 */
import type { XYPosition } from '@xyflow/react'
import {
  AtSign,
  CalendarClock,
  ImagePlus,
  type LucideIcon,
  MessageCircle,
  PenLine,
  Search,
  Target,
  Wallet,
} from 'lucide-react'
import type { WorkflowStage } from '../../../components/workflow/WorkflowStage.ts'
import type { WorkflowStatusKey } from '../../../components/workflow/WorkflowStatus.ts'
import { type GrowthDraft, growthKindLabel } from '../../../lib/growth/types.ts'
import {
  hasAnalyzedReferences,
  hasPendingImage,
  isAccountConfirmed,
  isAccountFresh,
  isContentConfirmed,
  isMaintenanceFresh,
  isMonetizationFresh,
  isNicheConfirmed,
  isNicheFresh,
  isPostsFresh,
  isResearchConfirmed,
  isResearchFresh,
  referencesVersionOf,
} from '../../../lib/growth/version.ts'

export const GROWTH_NODE_IDS = [
  'niche',
  'account',
  'research',
  'remix',
  'visual',
  'schedule',
  'engage',
  'monetize',
] as const

export type GrowthNodeId = (typeof GROWTH_NODE_IDS)[number]
export type GrowthNodeRunStatus = 'running' | 'waiting' | 'done' | 'error' | 'aborted'

export interface GrowthNodeSubstepDefinition {
  id: string
  label: string
}

export interface GrowthNodeHandle {
  target: 'top' | 'left' | 'right' | null
  source: 'bottom' | 'right' | 'left' | null
}

export interface GrowthNodeDefinition {
  id: GrowthNodeId
  index: number
  title: string
  hint: string
  stage: WorkflowStage
  icon: LucideIcon
  position: XYPosition
  handles: GrowthNodeHandle
  substeps: GrowthNodeSubstepDefinition[]
}

const sub = (id: string, label: string) => ({ id, label })

export const GROWTH_NODE_DEFINITIONS: Record<GrowthNodeId, GrowthNodeDefinition> = {
  niche: {
    id: 'niche',
    index: 1,
    title: '细分领域',
    hint: '第 1 天 · 选一个人们痴迷的领域',
    stage: 'capture',
    icon: Target,
    position: { x: 0, y: 0 },
    handles: { target: null, source: 'right' },
    substeps: [sub('generate', '生成定位方案'), sub('confirm', '确认定位')],
  },
  account: {
    id: 'account',
    index: 2,
    title: '账号包装',
    hint: '第 2 天 · 名字、用户名、简介和 logo',
    stage: 'analyze',
    icon: AtSign,
    position: { x: 384, y: 0 },
    handles: { target: 'left', source: 'right' },
    substeps: [sub('generate', '生成包装方案'), sub('logo', '生成 Logo'), sub('confirm', '确认包装')],
  },
  research: {
    id: 'research',
    index: 3,
    title: '对标拆解',
    hint: '第 3 天 · 录入爆款并拆出可复用结构',
    stage: 'analyze',
    icon: Search,
    position: { x: 768, y: 0 },
    handles: { target: 'left', source: 'right' },
    substeps: [sub('analyze', '拆解对标'), sub('summary', '汇总共性'), sub('confirm', '确认对标')],
  },
  remix: {
    id: 'remix',
    index: 4,
    title: '批量改写',
    hint: '第 4 天 · 按对标批量生成原创文案',
    stage: 'generate',
    icon: PenLine,
    position: { x: 1152, y: 0 },
    handles: { target: 'left', source: 'bottom' },
    substeps: [sub('generate', '批量生成文案'), sub('confirm', '确认文案')],
  },
  visual: {
    id: 'visual',
    index: 5,
    title: '帖子配图',
    hint: '第 4 天 · 给每条文案生成方形配图',
    stage: 'generate',
    icon: ImagePlus,
    position: { x: 1152, y: 220 },
    handles: { target: 'top', source: 'left' },
    substeps: [sub('generate', '逐条生成配图')],
  },
  schedule: {
    id: 'schedule',
    index: 6,
    title: '排期导出',
    hint: '第 5 天 · 自动分配发布时间并导出内容包',
    stage: 'deliver',
    icon: CalendarClock,
    position: { x: 768, y: 220 },
    handles: { target: 'right', source: 'left' },
    substeps: [sub('plan', '生成排期'), sub('export', '导出内容包')],
  },
  engage: {
    id: 'engage',
    index: 7,
    title: '运营维护',
    hint: '第 6 天 · 评论回复模板和每周维护清单',
    stage: 'deliver',
    icon: MessageCircle,
    position: { x: 384, y: 220 },
    handles: { target: 'right', source: 'left' },
    substeps: [sub('generate', '生成维护方案')],
  },
  monetize: {
    id: 'monetize',
    index: 8,
    title: '变现设置',
    hint: '第 7 天 · 数字产品、联盟佣金、品牌喊话',
    stage: 'deliver',
    icon: Wallet,
    position: { x: 0, y: 220 },
    handles: { target: 'right', source: null },
    substeps: [sub('generate', '生成变现方案')],
  },
}

export interface GrowthEdgeDefinition {
  id: string
  source: GrowthNodeId
  target: GrowthNodeId
  sourceHandle: string
  targetHandle: string
}

function edge(source: GrowthNodeId, target: GrowthNodeId): GrowthEdgeDefinition {
  return {
    id: `e-${source}-${target}`,
    source,
    target,
    sourceHandle: GROWTH_NODE_DEFINITIONS[source].handles.source ?? 'right',
    targetHandle: GROWTH_NODE_DEFINITIONS[target].handles.target ?? 'left',
  }
}

/** 线性主链：上游确认后下游才可运行，顺序对应 7 天流程。 */
export const GROWTH_EDGES: GrowthEdgeDefinition[] = [
  edge('niche', 'account'),
  edge('account', 'research'),
  edge('research', 'remix'),
  edge('remix', 'visual'),
  edge('visual', 'schedule'),
  edge('schedule', 'engage'),
  edge('engage', 'monetize'),
]

export const GROWTH_STATUS_LABEL: Record<WorkflowStatusKey, string> = {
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

export interface GrowthNodeRun {
  status: GrowthNodeRunStatus
  substep: string | null
  done: number | null
  total: number | null
  /** 真实进度文案，例如「已接收 320 字 · 6s」 */
  detail: string | null
  error: string | null
  startedAt: number | null
}

export type GrowthRunMap = Partial<Record<GrowthNodeId, GrowthNodeRun>>

export interface GrowthNodeSubstep extends GrowthNodeSubstepDefinition {
  status: WorkflowStatusKey
  done: number | null
  total: number | null
  detail: string | null
}

export interface GrowthNodeView {
  id: GrowthNodeId
  definition: GrowthNodeDefinition
  status: WorkflowStatusKey
  summary: string
  substeps: GrowthNodeSubstep[]
  error: string | null
  progress: { done: number; total: number } | null
  startedAt: number | null
}

export function canRunNode(id: GrowthNodeId, draft: GrowthDraft): boolean {
  switch (id) {
    case 'niche':
      return draft.nicheInput.trim().length > 0
    case 'account':
      return isNicheConfirmed(draft)
    case 'research':
      return isAccountConfirmed(draft)
    case 'remix':
      return isResearchConfirmed(draft)
    case 'visual':
    case 'schedule':
      return isContentConfirmed(draft) && draft.posts.length > 0
    case 'engage':
      return isContentConfirmed(draft)
    case 'monetize':
      return isNicheConfirmed(draft)
  }
}

export type GrowthNextAction = 'niche' | 'account' | 'research' | 'remix' | 'engage' | 'monetize'

export type GrowthNextStep =
  | { kind: 'action'; action: GrowthNextAction; node: GrowthNodeId }
  | { kind: 'wait'; node: GrowthNodeId; message: string }
  | { kind: 'done' }

/** 「开始/继续」共用：按 draft 当前缺口给出一个动作，人工确认节点返回 wait。 */
export function nextGrowthStep(draft: GrowthDraft): GrowthNextStep {
  if (!draft.nicheInput.trim()) {
    return { kind: 'wait', node: 'niche', message: '先填写细分领域' }
  }
  if (!isNicheFresh(draft)) return { kind: 'action', action: 'niche', node: 'niche' }
  if (!isNicheConfirmed(draft)) return { kind: 'wait', node: 'niche', message: '确认定位方案后继续' }
  if (!isAccountFresh(draft)) return { kind: 'action', action: 'account', node: 'account' }
  if (!isAccountConfirmed(draft)) return { kind: 'wait', node: 'account', message: '确认账号包装后继续' }
  if (draft.references.length === 0) return { kind: 'wait', node: 'research', message: '至少添加一条对标内容' }
  if (!isResearchFresh(draft)) return { kind: 'action', action: 'research', node: 'research' }
  if (!isResearchConfirmed(draft)) return { kind: 'wait', node: 'research', message: '确认对标拆解后继续' }
  if (!isPostsFresh(draft)) return { kind: 'action', action: 'remix', node: 'remix' }
  if (!isContentConfirmed(draft)) return { kind: 'wait', node: 'remix', message: '确认文案后继续' }
  if (hasPendingImage(draft)) return { kind: 'wait', node: 'visual', message: '图片生成中，完成后继续' }
  if (draft.posts.some((post) => post.imageStatus === 'error')) {
    return { kind: 'wait', node: 'visual', message: '有配图生成失败，重试或跳过' }
  }
  if (draft.schedule.length < draft.posts.length) {
    return { kind: 'wait', node: 'schedule', message: '生成排期并导出内容包' }
  }
  if (!isMaintenanceFresh(draft)) return { kind: 'action', action: 'engage', node: 'engage' }
  if (!isMonetizationFresh(draft)) return { kind: 'action', action: 'monetize', node: 'monetize' }
  return { kind: 'done' }
}

function imageProgress(draft: GrowthDraft): { done: number; total: number; failed: number } {
  return {
    done: draft.posts.filter((post) => post.imageStatus === 'done').length,
    total: draft.posts.length,
    failed: draft.posts.filter((post) => post.imageStatus === 'error').length,
  }
}

function summaryOf(id: GrowthNodeId, draft: GrowthDraft): string {
  switch (id) {
    case 'niche':
      if (!draft.nicheInput.trim()) return '填写细分领域'
      if (!draft.nicheBrief) return '等待生成定位方案'
      if (!isNicheFresh(draft)) return '输入已变化，重新生成'
      return `${draft.nicheBrief.niche.slice(0, 18)} · ${draft.nicheBrief.pillars.length} 个内容支柱`
    case 'account':
      if (!draft.account) return isNicheConfirmed(draft) ? '等待生成包装方案' : '等待确认定位'
      if (!isAccountFresh(draft)) return '上游已变化，重新生成'
      return `@${draft.account.username} · ${draft.account.displayName}`.slice(0, 28)
    case 'research': {
      const analyzed = draft.references.filter((reference) => reference.analysis).length
      if (draft.references.length === 0) return '等待添加对标'
      return `${draft.references.length} 条对标 · ${analyzed} 条已拆解`
    }
    case 'remix':
      if (draft.posts.length === 0) return '等待生成文案'
      if (!isPostsFresh(draft)) return '上游已变化，文案已过期'
      return `${draft.posts.length} 条文案 · ${isContentConfirmed(draft) ? '已确认' : '待确认'}`
    case 'visual': {
      const progress = imageProgress(draft)
      if (progress.total === 0) return '等待确认文案'
      return `${progress.done}/${progress.total} 张${progress.failed > 0 ? ` · ${progress.failed} 失败` : ''}`
    }
    case 'schedule':
      if (draft.schedule.length === 0) return '等待生成排期'
      return `${draft.schedule.length} 条排期 · 起 ${draft.startDate.slice(5)}`
    case 'engage':
      if (!draft.maintenance) return '等待生成维护方案'
      if (!isMaintenanceFresh(draft)) return '内容已变化，重新生成'
      return `${draft.maintenance.replies.length} 条回复 · ${draft.maintenance.checklist.length} 项清单`
    case 'monetize':
      if (!draft.monetization) return '等待生成变现方案'
      if (!isMonetizationFresh(draft)) return '定位已变化，重新生成'
      if (draft.monetization.selectedKind) return `已选：${growthKindLabel(draft.monetization.selectedKind)}`
      return `${draft.monetization.options.length} 个变现方案`
  }
}

function nodeStatus(id: GrowthNodeId, draft: GrowthDraft, run: GrowthNodeRun | undefined): WorkflowStatusKey {
  if (run?.status === 'running') return 'running'
  if (id === 'visual' && draft.posts.some((post) => post.imageStatus === 'generating')) return 'running'
  if (id === 'account' && draft.logoStatus === 'generating') return 'running'
  if (run?.status === 'waiting') return 'waiting_human'
  if (run?.status === 'error') return 'error'
  if (run?.status === 'aborted') return 'warning'

  switch (id) {
    case 'niche':
      if (isNicheFresh(draft)) return isNicheConfirmed(draft) ? 'success' : 'waiting_human'
      if (draft.nicheBrief) return 'warning'
      return canRunNode(id, draft) ? 'ready' : 'idle'
    case 'account':
      if (isAccountFresh(draft)) return isAccountConfirmed(draft) ? 'success' : 'waiting_human'
      if (draft.account) return 'warning'
      return canRunNode(id, draft) ? 'ready' : 'idle'
    case 'research':
      if (isResearchFresh(draft)) return isResearchConfirmed(draft) ? 'success' : 'waiting_human'
      if (draft.researchSummary.length > 0 && draft.researchVersion !== referencesVersionOf(draft)) return 'warning'
      if (draft.references.length > 0 || hasAnalyzedReferences(draft)) {
        return canRunNode(id, draft) ? 'ready' : 'idle'
      }
      return 'idle'
    case 'remix':
      if (isPostsFresh(draft)) return isContentConfirmed(draft) ? 'success' : 'waiting_human'
      if (draft.posts.length > 0) return 'warning'
      return canRunNode(id, draft) ? 'ready' : 'idle'
    case 'visual': {
      const progress = imageProgress(draft)
      if (progress.failed > 0) return 'warning'
      if (progress.total > 0 && progress.done === progress.total) return 'success'
      return canRunNode(id, draft) ? 'ready' : 'idle'
    }
    case 'schedule':
      if (draft.posts.length > 0 && draft.schedule.length >= draft.posts.length) return 'success'
      return canRunNode(id, draft) ? 'ready' : 'idle'
    case 'engage':
      if (isMaintenanceFresh(draft)) return 'success'
      if (draft.maintenance) return 'warning'
      return canRunNode(id, draft) ? 'ready' : 'idle'
    case 'monetize':
      if (isMonetizationFresh(draft)) return 'success'
      if (draft.monetization) return 'warning'
      return canRunNode(id, draft) ? 'ready' : 'idle'
  }
}

function substepStatus(
  node: GrowthNodeDefinition,
  substepIndex: number,
  run: GrowthNodeRun | undefined,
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

export function deriveGrowthNodes(input: { draft: GrowthDraft; run: GrowthRunMap }): GrowthNodeView[] {
  return GROWTH_NODE_IDS.map((id) => {
    const definition = GROWTH_NODE_DEFINITIONS[id]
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
        detail: run?.substep === item.id ? (run?.detail ?? null) : null,
      })),
      error: run?.status === 'error' ? (run.error ?? '运行失败') : null,
      progress,
      startedAt: run?.startedAt ?? null,
    }
  })
}
