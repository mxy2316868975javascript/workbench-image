/** 漫画工作流的节点定义、状态推导和连线；draft 是唯一数据源，run 只记录进行中状态。 */

import type { XYPosition } from '@xyflow/react'
import {
  Activity,
  Clapperboard,
  FileText,
  Flag,
  Image,
  Images,
  LayoutList,
  LayoutTemplate,
  Link2,
  type LucideIcon,
  Megaphone,
  Package,
  ShieldCheck,
} from 'lucide-react'
import type { ComicDraft } from '@/lib/comic'
import { comicContentHash, isExportCurrent, isQaConfirmed, panelHasStoredImage, publishMetaIssues } from '@/lib/comic'
import { checkPublish, type PublishQaResult } from '../publishQa'
import { storyboardHash } from '../storyboardQa'

export const COMIC_NODE_IDS = [
  'source',
  'brief',
  'beats',
  'pagePlan',
  'storyboard',
  'publishMeta',
  'cover',
  'pages',
  'layout',
  'qa',
  'export',
  'done',
] as const

export type ComicNodeId = (typeof COMIC_NODE_IDS)[number]
export type ComicNodeStatus = 'idle' | 'ready' | 'running' | 'success' | 'warning' | 'error' | 'skipped'
export type ComicSubstepStatus = 'pending' | 'running' | 'success' | 'warning' | 'error' | 'skipped' | 'canceled'

export interface ComicNodeSubstepDefinition {
  id: string
  label: string
}

export interface ComicNodeHandle {
  target: 'top' | 'left' | 'right' | null
  source: 'bottom' | 'right' | 'left' | null
}

export interface ComicNodeDefinition {
  id: ComicNodeId
  index: number
  title: string
  hint: string
  icon: LucideIcon
  position: XYPosition
  handles: ComicNodeHandle
  substeps: ComicNodeSubstepDefinition[]
  /** 需要人工确认后才算完成 */
  review: boolean
}

const sub = (id: string, label: string) => ({ id, label })

export const COMIC_NODE_DEFINITIONS: Record<ComicNodeId, ComicNodeDefinition> = {
  source: {
    id: 'source',
    index: 1,
    title: '来源与角色',
    hint: '角色卡 + 小红书链接/文案',
    icon: Link2,
    position: { x: 0, y: 0 },
    handles: { target: null, source: 'right' },
    substeps: [sub('character', '选择角色卡'), sub('source', '读取链接/文案'), sub('validate', '检查端点与素材')],
    review: false,
  },
  brief: {
    id: 'brief',
    index: 2,
    title: '内容简报',
    hint: '观点、读者、情绪与行动',
    icon: FileText,
    position: { x: 384, y: 0 },
    handles: { target: 'left', source: 'right' },
    substeps: [sub('generate', '生成简报'), sub('review', '核对简报')],
    review: false,
  },
  beats: {
    id: 'beats',
    index: 3,
    title: '情绪曲线',
    hint: '把长文拆成转折',
    icon: Activity,
    position: { x: 768, y: 0 },
    handles: { target: 'left', source: 'bottom' },
    substeps: [sub('generate', '生成转折'), sub('review', '核对转折')],
    review: false,
  },
  pagePlan: {
    id: 'pagePlan',
    index: 4,
    title: '页面规划',
    hint: '页数由模型决定，3–12 页',
    icon: LayoutList,
    position: { x: 768, y: 200 },
    handles: { target: 'top', source: 'left' },
    substeps: [sub('generate', '规划页面'), sub('review', '核对页数')],
    review: false,
  },
  storyboard: {
    id: 'storyboard',
    index: 5,
    title: '分镜与表演',
    hint: '文案 + 动作 + 表情 + 镜头',
    icon: Clapperboard,
    position: { x: 384, y: 200 },
    handles: { target: 'right', source: 'left' },
    substeps: [sub('generate', '生成分镜'), sub('review', '核对表演')],
    review: true,
  },
  publishMeta: {
    id: 'publishMeta',
    index: 6,
    title: '发布文案',
    hint: '小红书标题、正文与标签',
    icon: Megaphone,
    position: { x: 0, y: 200 },
    handles: { target: 'right', source: 'bottom' },
    substeps: [sub('generate', '生成文案'), sub('review', '核对文案')],
    review: false,
  },
  cover: {
    id: 'cover',
    index: 7,
    title: '封面',
    hint: '独立 3:4 主视觉',
    icon: Image,
    position: { x: 0, y: 400 },
    handles: { target: 'top', source: 'right' },
    substeps: [sub('generate', '生成封面'), sub('review', '核对封面')],
    review: false,
  },
  pages: {
    id: 'pages',
    index: 8,
    title: '内页生成',
    hint: '逐格生图并自动选用',
    icon: Images,
    position: { x: 384, y: 400 },
    handles: { target: 'left', source: 'right' },
    substeps: [sub('plan', '整理画格'), sub('generate', '生成内页'), sub('review', '核对内页')],
    review: false,
  },
  layout: {
    id: 'layout',
    index: 9,
    title: '排版',
    hint: '1080×1440 成页与标题',
    icon: LayoutTemplate,
    position: { x: 768, y: 400 },
    handles: { target: 'left', source: 'bottom' },
    substeps: [sub('render', '渲染成页'), sub('review', '核对排版')],
    review: false,
  },
  qa: {
    id: 'qa',
    index: 10,
    title: '发布检查',
    hint: '元数据、页数、图片与表演',
    icon: ShieldCheck,
    position: { x: 768, y: 600 },
    handles: { target: 'top', source: 'left' },
    substeps: [sub('rules', '规则检查'), sub('review', '确认发布')],
    review: true,
  },
  export: {
    id: 'export',
    index: 11,
    title: '导出发布包',
    hint: '封面 + 内页 + 文案 + QA',
    icon: Package,
    position: { x: 384, y: 600 },
    handles: { target: 'right', source: 'left' },
    substeps: [sub('package', '打包 ZIP'), sub('download', '下载发布包')],
    review: false,
  },
  done: {
    id: 'done',
    index: 12,
    title: '完成',
    hint: '打开项目或发布页',
    icon: Flag,
    position: { x: 0, y: 600 },
    handles: { target: 'right', source: null },
    substeps: [],
    review: false,
  },
}

export interface ComicEdgeDefinition {
  id: string
  source: ComicNodeId
  target: ComicNodeId
  sourceHandle: string
  targetHandle: string
}

export const COMIC_EDGES: ComicEdgeDefinition[] = COMIC_NODE_IDS.slice(0, -1).map((source, index) => {
  const target = COMIC_NODE_IDS[index + 1] as ComicNodeId
  return {
    id: `e-${source}-${target}`,
    source,
    target,
    sourceHandle: COMIC_NODE_DEFINITIONS[source].handles.source ?? 'right',
    targetHandle: COMIC_NODE_DEFINITIONS[target].handles.target ?? 'left',
  }
})

export const COMIC_STATUS_META: Record<
  ComicNodeStatus,
  { label: string; tone: 'muted' | 'accent' | 'info' | 'success' | 'warn' | 'danger' }
> = {
  idle: { label: '待开始', tone: 'muted' },
  ready: { label: '可运行', tone: 'accent' },
  running: { label: '运行中', tone: 'info' },
  success: { label: '已完成', tone: 'success' },
  warning: { label: '有警告', tone: 'warn' },
  error: { label: '失败', tone: 'danger' },
  skipped: { label: '已跳过', tone: 'muted' },
}

export interface ComicNodeRun {
  status: 'running' | 'done' | 'error' | 'aborted'
  substep: string | null
  done: number | null
  total: number | null
  error: string | null
  startedAt: number | null
  /** 本次运行校验过的内容版本；layout 用它判断草稿是否已变化。 */
  hash: string | null
}

export interface ComicNodeSubstep extends ComicNodeSubstepDefinition {
  status: ComicSubstepStatus
  done: number | null
  total: number | null
}

export interface ComicNodeView {
  id: ComicNodeId
  definition: ComicNodeDefinition
  status: ComicNodeStatus
  summary: string
  substeps: ComicNodeSubstep[]
  error: string | null
  startedAt: number | null
  progress: { done: number; total: number } | null
}

export type ComicRunMap = Partial<Record<ComicNodeId, ComicNodeRun>>

const REVIEW_NODES = new Set<ComicNodeId>(['storyboard', 'qa'])

export function isReviewNode(id: ComicNodeId): boolean {
  return REVIEW_NODES.has(id)
}

function hasSource(draft: ComicDraft): boolean {
  return Boolean(draft.script.source.trim())
}

function hasCast(draft: ComicDraft): boolean {
  return draft.cast.some((member) => member.description.trim())
}

function hasBrief(draft: ComicDraft): boolean {
  return Boolean(draft.script.brief?.claim.trim())
}

function hasBeats(draft: ComicDraft): boolean {
  return draft.script.beats.length > 0
}

function hasPagePlan(draft: ComicDraft): boolean {
  return draft.script.pagePlan.length > 0
}

function hasStoryboard(draft: ComicDraft): boolean {
  return (
    draft.script.storyboard.length > 0 &&
    draft.script.storyboard.every(
      (page) =>
        page.panels.length === 2 &&
        page.panels.every(
          (panel) =>
            Boolean(panel.headline?.trim()) &&
            Boolean(panel.action?.trim()) &&
            Boolean(panel.expression?.trim()) &&
            Boolean(panel.scene?.trim()),
        ),
    )
  )
}

function hasPublishMeta(draft: ComicDraft): boolean {
  return publishMetaIssues(draft.publish, draft.contentLanguage).length === 0
}

function pageProgress(draft: ComicDraft): { done: number; total: number } {
  const total = draft.pages.length * 2
  const done = draft.pages.reduce(
    (sum, page) => sum + page.panels.filter((panel) => panelHasStoredImage(panel)).length,
    0,
  )
  return { done, total }
}

function pagesDone(draft: ComicDraft): boolean {
  const { done, total } = pageProgress(draft)
  return total > 0 && done >= total
}

function canRun(id: ComicNodeId, draft: ComicDraft, qa: PublishQaResult): boolean {
  switch (id) {
    case 'source':
      return true
    case 'brief':
      return hasSource(draft)
    case 'beats':
      return hasBrief(draft)
    case 'pagePlan':
      return hasBeats(draft)
    case 'storyboard':
      return hasPagePlan(draft)
    case 'publishMeta':
      return hasStoryboard(draft)
    case 'cover':
      return hasPublishMeta(draft)
    case 'pages':
      return hasStoryboard(draft) && hasPublishMeta(draft)
    case 'layout':
      return pagesDone(draft)
    case 'qa':
      return pagesDone(draft)
    case 'export':
      return qa.passed && isQaConfirmed(draft)
    case 'done':
      return isExportCurrent(draft)
  }
}

function dataDone(id: ComicNodeId, draft: ComicDraft, qa: PublishQaResult, layoutDone: boolean): boolean {
  switch (id) {
    case 'source':
      return hasSource(draft) && hasCast(draft)
    case 'brief':
      return hasBrief(draft)
    case 'beats':
      return hasBeats(draft)
    case 'pagePlan':
      return hasPagePlan(draft)
    case 'storyboard':
      return hasStoryboard(draft)
    case 'publishMeta':
      return hasPublishMeta(draft)
    case 'cover':
      return Boolean(draft.publish.coverImageId)
    case 'pages':
      return pagesDone(draft)
    case 'layout':
      return layoutDone
    case 'qa':
      return qa.passed
    case 'export':
      return isExportCurrent(draft)
    case 'done':
      return isExportCurrent(draft)
  }
}

function summaryOf(id: ComicNodeId, draft: ComicDraft, qa: PublishQaResult, layoutDone: boolean): string {
  const pages = pageProgress(draft)
  switch (id) {
    case 'source':
      return draft.script.source.trim()
        ? `${draft.script.source.trim().length} 字 · ${draft.cast[0]?.name ?? '未选角色'}`
        : '等待链接或文案'
    case 'brief':
      return draft.script.brief?.claim || '等待生成'
    case 'beats':
      return draft.script.beats.length ? `${draft.script.beats.length} 个转折` : '等待生成'
    case 'pagePlan':
      return draft.script.pagePlan.length ? `${draft.script.pagePlan.length} 页（模型决定）` : '等待生成'
    case 'storyboard':
      if (draft.script.storyboard.length === 0) return '等待生成'
      return hasStoryboard(draft)
        ? `${draft.script.storyboard.length} 页 · ${draft.script.storyboard.length * 2} 格`
        : '分镜不完整，需补全动作/表情'
    case 'publishMeta':
      return draft.publish.title || '等待生成'
    case 'cover':
      return draft.publish.coverImageId ? '封面已生成' : '等待生成'
    case 'pages':
      return `${pages.done}/${pages.total} 格已选图`
    case 'layout':
      return layoutDone ? `${draft.pages.length} 页已校验` : `${draft.pages.length} 页待校验`
    case 'qa':
      if (qa.blockers.length) return `${qa.blockers.length} 个阻断`
      if (!isQaConfirmed(draft)) return '待人工确认'
      return qa.warnings.length ? `${qa.warnings.length} 个提醒` : '通过'
    case 'export':
      return isExportCurrent(draft) ? '已导出' : '等待导出'
    case 'done':
      return isExportCurrent(draft) ? '完成' : '等待导出'
  }
}

function substepsOf(id: ComicNodeId, draft: ComicDraft, qa: PublishQaResult, layoutDone: boolean): ComicNodeSubstep[] {
  const definition = COMIC_NODE_DEFINITIONS[id]
  const pages = pageProgress(draft)
  const mark = (done: boolean): ComicSubstepStatus => (done ? 'success' : 'pending')
  const statusFor = (substepId: string): ComicSubstepStatus => {
    switch (id) {
      case 'source':
        if (substepId === 'character') return mark(Boolean(draft.cast[0]?.cardId))
        if (substepId === 'source') return mark(hasSource(draft))
        return mark(hasCast(draft) && hasSource(draft))
      case 'brief':
        return mark(hasBrief(draft))
      case 'beats':
        return mark(hasBeats(draft))
      case 'pagePlan':
        return mark(hasPagePlan(draft))
      case 'storyboard':
        return mark(hasStoryboard(draft))
      case 'publishMeta':
        return mark(hasPublishMeta(draft))
      case 'cover':
        return mark(Boolean(draft.publish.coverImageId))
      case 'pages':
        if (substepId === 'plan') return mark(hasStoryboard(draft))
        if (substepId === 'generate') return mark(pages.done > 0)
        return mark(pages.done >= pages.total && pages.total > 0)
      case 'layout':
        return mark(layoutDone)
      case 'qa':
        if (substepId === 'rules') return mark(qa.passed)
        return mark(isQaConfirmed(draft))
      case 'export':
        return mark(isExportCurrent(draft))
      case 'done':
        return mark(isExportCurrent(draft))
    }
  }
  return definition.substeps.map((substep) => ({
    ...substep,
    status: statusFor(substep.id),
    done: id === 'pages' ? pages.done : null,
    total: id === 'pages' ? pages.total : null,
  }))
}

const SCRIPT_NODES = new Set<ComicNodeId>(['brief', 'beats', 'pagePlan', 'storyboard'])

/** 上游改动后，这些节点需要复核；确认后 stale 会被清掉。 */
export function comicNodeStale(id: ComicNodeId, draft: ComicDraft): boolean {
  if (!SCRIPT_NODES.has(id)) return false
  return Boolean(draft.script.stale?.[id as 'brief' | 'beats' | 'pagePlan' | 'storyboard'])
}

/** 节点当前是否可以执行；一键运行用它阻止跳过发布文案等前置条件。 */
export function comicNodeRunnable(id: ComicNodeId, draft: ComicDraft): boolean {
  return canRun(id, draft, checkPublish(draft))
}

/** 已有产出但需要人工确认的节点；hash 不匹配时自动回到待确认。 */
export function comicNodeNeedsReview(id: ComicNodeId, draft: ComicDraft, qa = checkPublish(draft)): boolean {
  if (id === 'storyboard') {
    return hasStoryboard(draft) && draft.script.storyboardReviewedHash !== storyboardHash(draft.script.storyboard)
  }
  if (id === 'qa') return qa.passed && !isQaConfirmed(draft)
  return false
}

export interface DeriveComicNodesInput {
  draft: ComicDraft
  run: ComicRunMap
}

/** 从草稿 + 运行态推导节点视图；draft 数据是完成态，run 只覆盖进行中/失败。 */
export function deriveComicNodes({ draft, run }: DeriveComicNodesInput): ComicNodeView[] {
  const qa = checkPublish(draft)
  const layoutDone = run.layout?.status === 'done' && run.layout.hash === comicContentHash(draft)
  return COMIC_NODE_IDS.map((id) => {
    const definition = COMIC_NODE_DEFINITIONS[id]
    const current = run[id]
    const done = dataDone(id, draft, qa, layoutDone)
    const runnable = canRun(id, draft, qa)
    const needsReview = comicNodeNeedsReview(id, draft, qa)
    let status: ComicNodeStatus = 'idle'

    if (current?.status === 'running') status = 'running'
    else if (current?.status === 'error') status = 'error'
    else if (current?.status === 'aborted') status = 'warning'
    else if (done && needsReview) status = 'ready'
    else if (done) status = 'success'
    else if (runnable) status = 'ready'

    if (comicNodeStale(id, draft) && status !== 'running' && status !== 'error') status = 'warning'

    return {
      id,
      definition,
      status,
      summary: summaryOf(id, draft, qa, layoutDone),
      substeps: substepsOf(id, draft, qa, layoutDone).map((substep) =>
        current?.status === 'running' && current.substep === substep.id ? { ...substep, status: 'running' } : substep,
      ),
      error: current?.status === 'error' ? current.error : null,
      startedAt: current?.startedAt ?? null,
      progress:
        id === 'pages' || typeof current?.done === 'number'
          ? { done: current?.done ?? pageProgress(draft).done, total: current?.total ?? pageProgress(draft).total }
          : null,
    }
  })
}

/** 节点产出是否已经在草稿里；一键运行时用来跳过已完成节点。 */
export function comicNodeHasData(id: ComicNodeId, draft: ComicDraft, run: ComicRunMap = {}): boolean {
  if (id === 'layout') {
    return run.layout?.status === 'done' && run.layout.hash === comicContentHash(draft)
  }
  return dataDone(id, draft, checkPublish(draft), false)
}
