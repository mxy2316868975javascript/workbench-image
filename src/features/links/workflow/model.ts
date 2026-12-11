/** 链接拆解工作流：节点定义、状态推导和连线；draft 是唯一数据源，run 只记录进行中状态。 */
import type { XYPosition } from '@xyflow/react'
import { Eye, FileText, Filter, Link2, LogIn, type LucideIcon, MessagesSquare, Sparkles, UserCheck } from 'lucide-react'
import type { WorkflowStatusKey } from '../../../components/workflow/WorkflowStatus.ts'
import type { LinkDraft } from '../../../lib/link/types.ts'
import { platformLabel } from '../../../lib/link/types.ts'

export const LINK_NODE_IDS = ['link', 'login', 'content', 'comments', 'clean', 'analyze', 'review', 'preview'] as const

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
  icon: LucideIcon
  position: XYPosition
  handles: LinkNodeHandle
  substeps: LinkNodeSubstepDefinition[]
  /** 需要人工确认后才算完成 */
  review: boolean
}

const sub = (id: string, label: string) => ({ id, label })

export const LINK_NODE_DEFINITIONS: Record<LinkNodeId, LinkNodeDefinition> = {
  link: {
    id: 'link',
    index: 1,
    title: '链接解析',
    hint: '小红书 / 抖音链接',
    icon: Link2,
    position: { x: 0, y: 0 },
    handles: { target: null, source: 'right' },
    substeps: [sub('parse', '提取链接'), sub('platform', '识别平台')],
    review: false,
  },
  login: {
    id: 'login',
    index: 2,
    title: '登录平台',
    hint: '扫码后自动继续',
    icon: LogIn,
    position: { x: 384, y: 0 },
    handles: { target: 'left', source: 'right' },
    substeps: [sub('check', '检查登录态'), sub('scan', '等待扫码')],
    review: false,
  },
  content: {
    id: 'content',
    index: 3,
    title: '读取内容',
    hint: '标题、作者、互动和配图',
    icon: FileText,
    position: { x: 768, y: 0 },
    handles: { target: 'left', source: 'bottom' },
    substeps: [sub('metadata', '读取元数据'), sub('media', '准备配图')],
    review: false,
  },
  comments: {
    id: 'comments',
    index: 4,
    title: '抓取评论',
    hint: '滚动 + 展开回复',
    icon: MessagesSquare,
    position: { x: 768, y: 200 },
    handles: { target: 'top', source: 'left' },
    substeps: [sub('load', '加载评论'), sub('expand', '展开回复'), sub('collect', '收集结果')],
    review: false,
  },
  clean: {
    id: 'clean',
    index: 5,
    title: '清洗归档',
    hint: '去重、打标、统计',
    icon: Filter,
    position: { x: 384, y: 200 },
    handles: { target: 'right', source: 'left' },
    substeps: [sub('dedupe', '去重'), sub('flag', '打标'), sub('stats', '统计')],
    review: false,
  },
  analyze: {
    id: 'analyze',
    index: 6,
    title: '内容拆解',
    hint: '笑点对照 + 评论分类',
    icon: Sparkles,
    position: { x: 0, y: 200 },
    handles: { target: 'right', source: 'bottom' },
    substeps: [sub('rules', '规则分析'), sub('llm', '模型洞察')],
    review: false,
  },
  review: {
    id: 'review',
    index: 7,
    title: '人工确认',
    hint: '确认后打开预览',
    icon: UserCheck,
    position: { x: 0, y: 400 },
    handles: { target: 'top', source: 'right' },
    substeps: [sub('confirm', '确认分析')],
    review: true,
  },
  preview: {
    id: 'preview',
    index: 8,
    title: '结果预览',
    hint: '弹窗查看，结构化可复制',
    icon: Eye,
    position: { x: 384, y: 400 },
    handles: { target: 'left', source: null },
    substeps: [sub('open', '打开预览'), sub('copy', '复制结果')],
    review: false,
  },
}

export interface LinkEdgeDefinition {
  id: string
  source: LinkNodeId
  target: LinkNodeId
  sourceHandle: string
  targetHandle: string
}

export const LINK_EDGES: LinkEdgeDefinition[] = LINK_NODE_IDS.slice(0, -1).map((source, index) => {
  const target = LINK_NODE_IDS[index + 1] as LinkNodeId
  return {
    id: `e-${source}-${target}`,
    source,
    target,
    sourceHandle: LINK_NODE_DEFINITIONS[source].handles.source ?? 'right',
    targetHandle: LINK_NODE_DEFINITIONS[target].handles.target ?? 'left',
  }
})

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
  error: string | null
  startedAt: number | null
}

export type LinkRunMap = Partial<Record<LinkNodeId, LinkNodeRun>>

export interface LinkNodeSubstep extends LinkNodeSubstepDefinition {
  status: WorkflowStatusKey
  done: number | null
  total: number | null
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

export function hasStaleAnalysis(draft: LinkDraft): boolean {
  return Boolean(draft.analysis && draft.analysisVersion !== draft.contentVersion)
}

export function canRunNode(id: LinkNodeId, draft: LinkDraft): boolean {
  switch (id) {
    case 'link':
      return Boolean(draft.url)
    case 'login':
    case 'content':
      return Boolean(draft.platform)
    case 'comments':
      return Boolean(draft.source)
    case 'clean':
    case 'analyze':
      return Boolean(draft.stats)
    case 'review':
      return Boolean(draft.analysis) && !isConfirmed(draft)
    case 'preview':
      return Boolean(draft.analysis) && isConfirmed(draft) && !hasStaleAnalysis(draft)
  }
}

function hasDoneData(id: LinkNodeId, draft: LinkDraft): boolean {
  switch (id) {
    case 'link':
      return Boolean(draft.url && draft.platform)
    case 'login':
      return Boolean(draft.source)
    case 'content':
      return Boolean(draft.source)
    case 'comments':
      return Boolean(draft.stats)
    case 'clean':
      return Boolean(draft.stats)
    case 'analyze':
      return Boolean(draft.analysis)
    case 'review':
      return isConfirmed(draft)
    case 'preview':
      return Boolean(draft.previewedAt)
  }
}

function summaryOf(id: LinkNodeId, draft: LinkDraft): string {
  const source = draft.source
  switch (id) {
    case 'link':
      if (!draft.url) return '粘贴链接开始'
      return `${platformLabel(draft.platform)} · ${draft.url.replace(/^https?:\/\//, '').slice(0, 36)}`
    case 'login':
      if (source) return '已登录'
      return draft.platform ? '等待扫码' : '等待链接'
    case 'content':
      return source ? `${source.author || '未知作者'} · ${source.title || '未命名'}` : '等待读取'
    case 'comments':
      if (!draft.stats) return '等待抓取'
      return `${draft.stats.visibleTotal} 条${draft.stats.platformTotal !== null ? ` / 平台 ${draft.stats.platformTotal}` : ''}`
    case 'clean':
      if (!draft.stats) return '等待清洗'
      return `${draft.stats.topLevel} 主 + ${draft.stats.replies} 回复`
    case 'analyze': {
      if (!draft.analysis) return '等待分析'
      const active = draft.analysis.categories.filter(
        (category) => category.key !== 'other' && category.count > 0,
      ).length
      return `${draft.analysis.jokePairs.length} 组笑点 · ${active} 类评论`
    }
    case 'review':
      if (isConfirmed(draft)) return '已确认'
      return draft.analysis ? '待确认' : '等待分析'
    case 'preview':
      if (draft.previewedAt) return '已打开预览'
      return isConfirmed(draft) ? '打开弹窗预览' : '等待确认'
  }
}

function nodeStatus(id: LinkNodeId, draft: LinkDraft, run: LinkNodeRun | undefined): WorkflowStatusKey {
  if (run?.status === 'running') return 'running'
  if (run?.status === 'waiting') return 'waiting_human'
  if (run?.status === 'error') return 'error'
  if (run?.status === 'aborted') return 'warning'

  const done = hasDoneData(id, draft)
  const stale = hasStaleAnalysis(draft)

  if (id === 'review') {
    if (draft.analysis && !isConfirmed(draft)) {
      return (draft.stats?.visibleTotal ?? 0) === 0 ? 'warning' : 'waiting_human'
    }
    if (isConfirmed(draft)) return stale ? 'warning' : 'success'
    return canRunNode(id, draft) ? 'ready' : 'idle'
  }
  if (id === 'preview') {
    if (draft.previewedAt) return stale ? 'warning' : 'success'
    return canRunNode(id, draft) ? 'ready' : 'idle'
  }
  if (id === 'analyze') {
    if (done) return stale || (draft.stats?.visibleTotal ?? 0) === 0 ? 'warning' : 'success'
    return canRunNode(id, draft) ? 'ready' : 'idle'
  }
  if (id === 'comments') {
    if (draft.stats && ((draft.stats.missing ?? 0) > 0 || draft.stats.visibleTotal === 0)) return 'warning'
    if (done) return 'success'
    return canRunNode(id, draft) ? 'ready' : 'idle'
  }
  if (id === 'content' && draft.source && /安全限制|访问频繁|异常访问/.test(draft.source.title)) {
    return 'warning'
  }
  if (id === 'clean' && draft.stats?.visibleTotal === 0) return 'warning'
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
    if (current < 0 || substepIndex <= current) return substepIndex === Math.max(current, 0) ? 'error' : 'success'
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
      })),
      error: run?.status === 'error' ? (run.error ?? '运行失败') : null,
      progress,
      startedAt: run?.startedAt ?? null,
    }
  })
}

export function firstAttentionNode(nodes: LinkNodeView[]): LinkNodeId {
  return (
    nodes.find((node) => node.status === 'error')?.id ??
    nodes.find((node) => node.status === 'waiting_human')?.id ??
    'link'
  )
}
