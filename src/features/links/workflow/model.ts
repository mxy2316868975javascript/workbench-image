/** 链接拆解工作流：节点定义、状态推导和连线；draft 是唯一数据源，run 只记录进行中状态。 */
import type { XYPosition } from '@xyflow/react'
import {
  Eye,
  FileText,
  Filter,
  ImagePlus,
  Images,
  Languages,
  Link2,
  LogIn,
  type LucideIcon,
  ScanText,
  Sparkles,
  Type,
  UserCheck,
} from 'lucide-react'
import type { WorkflowStage } from '../../../components/workflow/WorkflowStage.ts'
import type { WorkflowStatusKey } from '../../../components/workflow/WorkflowStatus.ts'
import { isPlanComplete } from '../../../lib/link/plan-state.ts'
import type { LinkDraft } from '../../../lib/link/types.ts'
import { platformLabel } from '../../../lib/link/types.ts'
import type { LinkImageLanguage } from '../../../lib/link/generate.ts'

export const LINK_NODE_IDS = [
  'link',
  'login',
  'content',
  'clean',
  'vision',
  'analyze',
  'cover',
  'review',
  'sample',
  'translate',
  'batch',
  'en-sample',
  'en-batch',
  'preview',
  'en-preview',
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
    position: { x: 384, y: 0 },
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
    position: { x: 768, y: 0 },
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
    position: { x: 768, y: 180 },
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
    position: { x: 384, y: 180 },
    handles: { target: 'right', source: 'left' },
    substeps: [sub('ocr', '逐图识别'), sub('structure', '整理文案'), sub('plan', '整理画面')],
  },
  analyze: {
    id: 'analyze',
    index: 6,
    title: '内容拆解',
    hint: '规则摘要 + 模型洞察',
    stage: 'analyze',
    icon: Sparkles,
    position: { x: 0, y: 180 },
    handles: { target: 'right', source: 'bottom' },
    substeps: [sub('rules', '规则分析'), sub('llm', '模型洞察')],
  },
  cover: {
    id: 'cover',
    index: 7,
    title: '封面标题',
    hint: '模型出三条标题，人工选一条',
    stage: 'review',
    icon: Type,
    position: { x: 0, y: 360 },
    handles: { target: 'top', source: 'bottom' },
    substeps: [sub('ocr', '识别封面'), sub('brief', '生成文案'), sub('select', '选择标题')],
  },
  review: {
    id: 'review',
    index: 8,
    title: '人工确认',
    hint: '确认文案后再生成',
    stage: 'review',
    icon: UserCheck,
    position: { x: 0, y: 540 },
    handles: { target: 'top', source: 'right' },
    substeps: [sub('confirm', '确认分析')],
  },
  sample: {
    id: 'sample',
    index: 9,
    title: '生成样图',
    hint: '先出一张，确认质量',
    stage: 'generate',
    icon: ImagePlus,
    position: { x: 384, y: 360 },
    handles: { target: 'left', source: 'right' },
    substeps: [sub('plan', '整理画面'), sub('generate', '生成样图'), sub('confirm', '确认样图')],
  },
  translate: {
    id: 'translate',
    index: 10,
    title: '英文翻译',
    hint: '并行生成英文文案与英文图',
    stage: 'generate',
    icon: Languages,
    position: { x: 384, y: 540 },
    handles: { target: 'left', source: 'right' },
    substeps: [sub('text', '翻译文案'), sub('images', '翻译图上文字')],
  },
  batch: {
    id: 'batch',
    index: 11,
    title: '批量生成',
    hint: '按原图逐张生成',
    stage: 'generate',
    icon: Images,
    position: { x: 768, y: 360 },
    handles: { target: 'left', source: 'right' },
    substeps: [sub('generate', '逐张生成')],
  },
  'en-sample': {
    id: 'en-sample',
    index: 12,
    title: '英文样图',
    hint: '先出一张英文图，确认质量',
    stage: 'generate',
    icon: ImagePlus,
    position: { x: 768, y: 540 },
    handles: { target: 'left', source: 'bottom' },
    substeps: [sub('plan', '整理画面'), sub('generate', '生成英文样图'), sub('confirm', '确认英文样图')],
  },
  'en-batch': {
    id: 'en-batch',
    index: 13,
    title: '英文批量',
    hint: '按原图逐张生成英文图',
    stage: 'generate',
    icon: Images,
    position: { x: 768, y: 720 },
    handles: { target: 'top', source: 'right' },
    substeps: [sub('generate', '逐张生成')],
  },
  preview: {
    id: 'preview',
    index: 14,
    title: '结果预览',
    hint: '原图与生成图对照',
    stage: 'deliver',
    icon: Eye,
    position: { x: 1152, y: 360 },
    handles: { target: 'left', source: null },
    substeps: [sub('open', '打开预览'), sub('copy', '复制结果')],
  },
  'en-preview': {
    id: 'en-preview',
    index: 15,
    title: '英文预览',
    hint: '英文交付与英文图对照',
    stage: 'deliver',
    icon: Eye,
    position: { x: 1152, y: 720 },
    handles: { target: 'left', source: null },
    substeps: [sub('open', '打开英文预览'), sub('copy', '复制英文结果')],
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

/** 显式连线：review 之后分成中文和英文两条独立链路，各自生成、各自预览。 */
export const LINK_EDGES: LinkEdgeDefinition[] = [
  edge('link', 'login'),
  edge('login', 'content'),
  edge('content', 'clean'),
  edge('clean', 'vision'),
  edge('vision', 'analyze'),
  edge('analyze', 'cover'),
  edge('cover', 'review'),
  edge('review', 'sample'),
  edge('sample', 'batch'),
  edge('batch', 'preview'),
  edge('review', 'translate'),
  edge('translate', 'en-sample'),
  edge('en-sample', 'en-batch'),
  edge('en-batch', 'en-preview'),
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

/** 单张看效果：内容已确认且封面已确认，不要求样图已确认。 */
export function canGenerateSingleImage(draft: LinkDraft): boolean {
  return Boolean(
    draft.noteContent &&
      draft.confirmedVersion === draft.analysisVersion &&
      isCoverConfirmed(draft) &&
      !hasStaleAnalysis(draft),
  )
}

export function isEnSampleConfirmed(draft: LinkDraft): boolean {
  return Boolean(draft.enSampleVersion && draft.confirmedEnSampleVersion === draft.enSampleVersion)
}

export function hasEnSampleImage(draft: LinkDraft): boolean {
  return draft.enImagePlan.some((plan) => plan.status === 'sample' || plan.status === 'done')
}

export function enGenerationProgress(draft: LinkDraft): { done: number; total: number } {
  return {
    done: draft.enImagePlan.filter((plan) => isPlanComplete(plan)).length,
    total: draft.enImagePlan.length,
  }
}

export function hasStaleTranslation(draft: LinkDraft): boolean {
  const translation = draft.translation
  if (!translation) return false
  if (draft.translationVersion !== draft.contentVersion) return true
  // 旧版翻译没有 imageIllustrations；计划里有画面描述时要求重新翻译。
  return draft.enImagePlan.some(
    (plan) => Boolean(plan.illustration.trim()) && !translation.imageIllustrations?.[plan.index]?.trim(),
  )
}

export function hasSampleImage(draft: LinkDraft): boolean {
  return draft.imagePlan.some((plan) => plan.status === 'sample' || plan.status === 'done')
}

export function generationProgress(draft: LinkDraft): { done: number; total: number } {
  return {
    done: draft.imagePlan.filter((plan) => isPlanComplete(plan)).length,
    total: draft.imagePlan.length,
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
    case 'analyze':
      return Boolean(draft.noteContent || draft.source)
    case 'cover':
      return Boolean(draft.noteContent && (draft.analysis || draft.source))
    case 'review':
      // 封面标题在人工确认之前生成，画布上先显示待生成封面再进入待确认。
      return Boolean(draft.analysis && draft.coverBrief) && !isConfirmed(draft)
    case 'sample':
      return Boolean(draft.noteContent && isConfirmed(draft) && isCoverConfirmed(draft))
    case 'translate':
      return Boolean(draft.noteContent && isConfirmed(draft))
    case 'batch':
      return isSampleConfirmed(draft)
    case 'en-sample':
      return Boolean(draft.noteContent && draft.confirmedVersion && draft.translation && !hasStaleTranslation(draft))
    case 'en-batch':
      return isEnSampleConfirmed(draft)
    case 'en-preview':
      return Boolean(draft.translation) && !hasStaleTranslation(draft)
    case 'preview':
      return Boolean(draft.analysis) && isConfirmed(draft) && !hasStaleAnalysis(draft)
  }
}

export type LinkNextAction = 'vision' | 'analyze' | 'cover' | 'sample' | 'batch'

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
    return draft.source.imageUrls.length > 0
      ? { kind: 'action', action: 'vision', node: 'vision' }
      : { kind: 'action', action: 'analyze', node: 'analyze' }
  }
  if (!draft.analysis || hasStaleAnalysis(draft)) {
    return { kind: 'action', action: 'analyze', node: 'analyze' }
  }
  if (!draft.coverBrief) {
    return { kind: 'action', action: 'cover', node: 'cover' }
  }
  if (!isConfirmed(draft)) {
    return { kind: 'wait', node: 'review', message: '文案和封面标题已就绪，确认后再生成' }
  }
  if (!isCoverConfirmed(draft)) {
    return { kind: 'wait', node: 'cover', message: '选一条封面标题完成确认' }
  }
  if (!hasSampleImage(draft)) {
    if (draft.imagePlan[0]?.status === 'error') {
      return { kind: 'wait', node: 'sample', message: '样图生成失败，检查后重新生成' }
    }
    return { kind: 'action', action: 'sample', node: 'sample' }
  }
  if (!isSampleConfirmed(draft)) {
    return { kind: 'wait', node: 'sample', message: '样图已生成，确认后再批量生成' }
  }
  if (draft.imagePlan.some((plan) => !isPlanComplete(plan))) {
    if (draft.imagePlan.some((plan) => plan.status === 'error')) {
      return { kind: 'wait', node: 'batch', message: '有图片生成失败，检查后重新批量生成' }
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
    case 'analyze':
      return Boolean(draft.analysis)
    case 'cover':
      return isCoverConfirmed(draft)
    case 'review':
      return isConfirmed(draft)
    case 'sample':
      return hasSampleImage(draft)
    case 'translate':
      return Boolean(draft.translation)
    case 'batch':
      return (
        isSampleConfirmed(draft) && draft.imagePlan.length > 0 && draft.imagePlan.every((plan) => isPlanComplete(plan))
      )
    case 'en-sample':
      return hasEnSampleImage(draft)
    case 'en-batch':
      return (
        isEnSampleConfirmed(draft) &&
        draft.enImagePlan.length > 0 &&
        draft.enImagePlan.every((plan) => isPlanComplete(plan))
      )
    case 'en-preview':
      return Boolean(draft.enPreviewedAt)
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
    case 'clean':
      if (!source) return '等待清洗'
      return `${source.imageUrls.length} 张图 · ${source.tags.length} 个标签`
    case 'vision':
      if (!draft.noteContent) return '等待解析'
      return `${draft.noteContent.images.length} 张图 · ${draft.noteContent.segments.length} 段文案`
    case 'analyze': {
      if (!draft.analysis) return '等待分析'
      return `${draft.analysis.insights.length} 条观察`
    }
    case 'cover': {
      const title = draft.coverBrief?.titles[draft.coverBrief.selectedTitle] ?? ''
      if (!draft.coverBrief) return '等待生成标题'
      return isCoverConfirmed(draft) ? `已选：${title.slice(0, 16)}` : '选一条标题'
    }
    case 'review':
      if (isConfirmed(draft)) return hasStaleAnalysis(draft) ? '分析已过期，重新分析' : '已确认'
      if (!draft.analysis) return '等待分析'
      return hasStaleAnalysis(draft) ? '分析已过期，重新分析' : '待确认'
    case 'sample':
      if (!hasSampleImage(draft)) return '等待生成'
      return isSampleConfirmed(draft) ? '已确认样图' : '等待确认'
    case 'translate':
      if (!draft.translation) return '等待翻译'
      return `${draft.translation.title.slice(0, 20)} · ${draft.translation.tags.length} 个英文标签`
    case 'batch': {
      const generation = generationProgress(draft)
      return `${generation.done}/${generation.total} 张 · ${draft.imagePlan.filter((plan) => plan.status === 'error').length} 失败`
    }
    case 'en-sample':
      if (!hasEnSampleImage(draft)) return '等待生成'
      return isEnSampleConfirmed(draft) ? '已确认英文样图' : '等待确认'
    case 'en-batch': {
      const english = enGenerationProgress(draft)
      return `${english.done}/${english.total} 张`
    }
    case 'preview':
      if (draft.previewedAt) return '已打开预览'
      return isConfirmed(draft) ? '打开弹窗预览' : '等待确认'
    case 'en-preview':
      if (draft.enPreviewedAt) return '已打开英文预览'
      return draft.translation ? '打开英文预览' : '等待翻译'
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
    if (draft.analysis && !isConfirmed(draft)) return stale ? 'ready' : 'waiting_human'
    if (isConfirmed(draft)) return stale ? 'warning' : 'success'
    return canRunNode(id, draft) ? 'ready' : 'idle'
  }
  if (id === 'preview') {
    if (draft.previewedAt) return stale ? 'warning' : 'success'
    return canRunNode(id, draft) ? 'ready' : 'idle'
  }
  if (id === 'analyze') {
    if (done) return stale ? 'warning' : 'success'
    return canRunNode(id, draft) ? 'ready' : 'idle'
  }
  if (id === 'cover') {
    if (isCoverConfirmed(draft)) return 'success'
    if (draft.coverBrief) return 'waiting_human'
    return canRunNode(id, draft) ? 'ready' : 'idle'
  }
  if (id === 'sample') {
    if (!hasSampleImage(draft)) return canRunNode(id, draft) ? 'ready' : 'idle'
    return isSampleConfirmed(draft) ? 'success' : 'waiting_human'
  }
  if (id === 'translate') {
    if (!draft.translation) return canRunNode(id, draft) ? 'ready' : 'idle'
    return hasStaleTranslation(draft) ? 'warning' : 'success'
  }
  if (id === 'batch') {
    if (done) return 'success'
    if (draft.imagePlan.some((plan) => plan.status === 'error')) return 'warning'
    return canRunNode(id, draft) ? 'ready' : 'idle'
  }
  if (id === 'en-sample') {
    if (!hasEnSampleImage(draft)) return canRunNode(id, draft) ? 'ready' : 'idle'
    return isEnSampleConfirmed(draft) ? 'success' : 'waiting_human'
  }
  if (id === 'en-batch') {
    if (done) return 'success'
    if (draft.enImagePlan.some((plan) => plan.status === 'error')) return 'warning'
    return canRunNode(id, draft) ? 'ready' : 'idle'
  }
  if (id === 'en-preview') {
    if (draft.enPreviewedAt) return hasStaleTranslation(draft) ? 'warning' : 'success'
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
      error: run?.status === 'error' ? (run.error ?? '运行失败') : null,
      progress,
      startedAt: run?.startedAt ?? null,
    }
  })
}

/** 预览按钮是否应禁用，供 LinksPage 和 inspector preview 节点共享。 */
export function previewDisabledFor(draft: LinkDraft, language: LinkImageLanguage): boolean {
  if (language === 'en') {
    return !draft.translation || hasStaleTranslation(draft)
  }
  return !isConfirmed(draft) || hasStaleAnalysis(draft)
}
