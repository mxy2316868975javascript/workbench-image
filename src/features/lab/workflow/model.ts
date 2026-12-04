/**
 * 创作工作流的纯状态模型：节点、子步骤、状态迁移和摘要派生。
 * 不依赖 React / zustand，方便直接用 node --test 验证。
 */

import type { NoteImageContent, ParsedNoteContent } from '@/lib/noteContent'

export const LAB_NODE_IDS = ['source', 'vision', 'content', 'character', 'storyboard', 'save', 'done'] as const

export type LabNodeId = (typeof LAB_NODE_IDS)[number]

export type LabNodeStatus = 'idle' | 'ready' | 'running' | 'success' | 'warning' | 'error' | 'skipped'

export type LabSubstepStatus = 'pending' | 'running' | 'success' | 'warning' | 'error' | 'skipped' | 'canceled'

export interface LabSubstepDefinition {
  id: string
  label: string
}

export interface LabSubstep extends LabSubstepDefinition {
  status: LabSubstepStatus
  startedAt: number | null
  finishedAt: number | null
  detail: string | null
  done: number | null
  total: number | null
}

export interface LabNodeState {
  status: LabNodeStatus
  startedAt: number | null
  finishedAt: number | null
  error: string | null
  substeps: LabSubstep[]
}

export interface LabFlowState {
  nodes: Record<LabNodeId, LabNodeState>
  /** 右侧检查器当前展示的节点 */
  selected: LabNodeId
  /** 正在运行的节点，用于画布自动居中和工具栏状态 */
  active: LabNodeId | null
}

export const LAB_SUBSTEPS: Record<LabNodeId, readonly LabSubstepDefinition[]> = {
  source: [
    { id: 'link', label: '校验链接' },
    { id: 'extract', label: '读取分享页与配图' },
  ],
  vision: [
    { id: 'recognize', label: '视觉模型逐图识别' },
    { id: 'merge', label: '汇总文字与描述' },
  ],
  content: [
    { id: 'structure', label: '整理文案结构' },
    { id: 'segments', label: '断句与分类' },
    { id: 'quality', label: '质量评估' },
  ],
  character: [
    { id: 'library', label: '读取角色卡库' },
    { id: 'match', label: '匹配文案角色' },
    { id: 'select', label: '确认角色（可跳过）' },
  ],
  storyboard: [
    { id: 'plan', label: '规划页数与格子' },
    { id: 'model', label: '生成画面描述' },
    { id: 'validate', label: '校验画面数量' },
    { id: 'apply', label: '应用画面描述' },
  ],
  save: [
    { id: 'project', label: '创建项目' },
    { id: 'references', label: '保存角色参考图' },
    { id: 'draft', label: '写入项目草稿' },
    { id: 'activate', label: '设为当前项目' },
  ],
  done: [],
}

export type LabFlowAction =
  | { type: 'node/start'; node: LabNodeId; at?: number }
  | {
      type: 'node/finish'
      node: LabNodeId
      status: LabNodeStatus
      error?: string | null
      at?: number
    }
  | { type: 'substep/start'; node: LabNodeId; substep: string; at?: number }
  | {
      type: 'substep/progress'
      node: LabNodeId
      substep: string
      done: number
      total: number
      detail?: string
    }
  | {
      type: 'substep/finish'
      node: LabNodeId
      substep: string
      status: LabSubstepStatus
      detail?: string | null
      at?: number
    }
  | { type: 'node/reset'; nodes: readonly LabNodeId[] }
  | { type: 'node/select'; node: LabNodeId }
  | { type: 'flow/reset'; selected?: LabNodeId }

function createSubstep(definition: LabSubstepDefinition): LabSubstep {
  return {
    ...definition,
    status: 'pending',
    startedAt: null,
    finishedAt: null,
    detail: null,
    done: null,
    total: null,
  }
}

function createNode(node: LabNodeId): LabNodeState {
  return {
    status: 'idle',
    startedAt: null,
    finishedAt: null,
    error: null,
    substeps: LAB_SUBSTEPS[node].map(createSubstep),
  }
}

export function createLabFlow(selected: LabNodeId = 'source'): LabFlowState {
  const nodes = Object.fromEntries(LAB_NODE_IDS.map((node) => [node, createNode(node)])) as Record<
    LabNodeId,
    LabNodeState
  >
  return { nodes, selected, active: null }
}

const TERMINAL_SUBSTEP_STATUS: Record<LabNodeStatus, LabSubstepStatus> = {
  idle: 'canceled',
  ready: 'canceled',
  running: 'canceled',
  success: 'success',
  warning: 'warning',
  error: 'error',
  skipped: 'skipped',
}

function updateSubstep(
  node: LabNodeState,
  substepId: string,
  update: (substep: LabSubstep) => LabSubstep,
): LabNodeState {
  const index = node.substeps.findIndex((item) => item.id === substepId)
  if (index < 0) return node
  const substeps = node.substeps.slice()
  const current = substeps[index]
  if (!current) return node
  substeps[index] = update(current)
  return { ...node, substeps }
}

function updateNode(
  state: LabFlowState,
  nodeId: LabNodeId,
  update: (node: LabNodeState) => LabNodeState,
): LabFlowState {
  return {
    ...state,
    nodes: { ...state.nodes, [nodeId]: update(state.nodes[nodeId]) },
  }
}

export function labFlowReducer(state: LabFlowState, action: LabFlowAction): LabFlowState {
  switch (action.type) {
    case 'node/start': {
      const at = action.at ?? Date.now()
      return {
        ...updateNode(state, action.node, () => ({
          ...createNode(action.node),
          status: 'running',
          startedAt: at,
        })),
        active: action.node,
        selected: action.node,
      }
    }

    case 'node/finish': {
      const at = action.at ?? Date.now()
      const next = updateNode(state, action.node, (node) => ({
        ...node,
        status: action.status,
        finishedAt: at,
        error: action.error ?? null,
        substeps: node.substeps.map((substep) =>
          substep.status === 'running' || substep.status === 'pending'
            ? {
                ...substep,
                status: substep.status === 'pending' ? substep.status : TERMINAL_SUBSTEP_STATUS[action.status],
                finishedAt: substep.status === 'running' ? at : substep.finishedAt,
              }
            : substep,
        ),
      }))
      return {
        ...next,
        active: next.active === action.node ? null : next.active,
      }
    }

    case 'substep/start': {
      const at = action.at ?? Date.now()
      return updateNode(state, action.node, (node) =>
        updateSubstep(node, action.substep, (substep) => ({
          ...substep,
          status: 'running',
          startedAt: at,
          finishedAt: null,
          detail: null,
        })),
      )
    }

    case 'substep/progress':
      return updateNode(state, action.node, (node) =>
        updateSubstep(node, action.substep, (substep) => ({
          ...substep,
          done: action.done,
          total: action.total,
          detail: action.detail ?? substep.detail,
        })),
      )

    case 'substep/finish': {
      const at = action.at ?? Date.now()
      return updateNode(state, action.node, (node) =>
        updateSubstep(node, action.substep, (substep) => ({
          ...substep,
          status: action.status,
          finishedAt: at,
          detail: action.detail === undefined ? substep.detail : action.detail,
        })),
      )
    }

    case 'node/reset': {
      const ids = new Set<LabNodeId>(action.nodes)
      const nodes = { ...state.nodes }
      for (const node of LAB_NODE_IDS) {
        if (ids.has(node)) nodes[node] = createNode(node)
      }
      return {
        ...state,
        nodes,
        active: state.active && ids.has(state.active) ? null : state.active,
        selected: ids.has(state.selected) ? 'source' : state.selected,
      }
    }

    case 'node/select':
      return { ...state, selected: action.node }

    case 'flow/reset':
      return createLabFlow(action.selected ?? 'source')
  }
}

const NODE_STATUSES: LabNodeStatus[] = ['idle', 'ready', 'running', 'success', 'warning', 'error', 'skipped']
const SUBSTEP_STATUSES: LabSubstepStatus[] = [
  'pending',
  'running',
  'success',
  'warning',
  'error',
  'skipped',
  'canceled',
]

function asRecord(value: unknown): Record<string, unknown> | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null
  return value as Record<string, unknown>
}

function asNodeId(value: unknown): LabNodeId | null {
  return typeof value === 'string' && LAB_NODE_IDS.includes(value as LabNodeId) ? (value as LabNodeId) : null
}

function asNodeStatus(value: unknown): LabNodeStatus {
  return typeof value === 'string' && NODE_STATUSES.includes(value as LabNodeStatus) ? (value as LabNodeStatus) : 'idle'
}

function asSubstepStatus(value: unknown): LabSubstepStatus {
  return typeof value === 'string' && SUBSTEP_STATUSES.includes(value as LabSubstepStatus)
    ? (value as LabSubstepStatus)
    : 'pending'
}

function asNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function asText(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null
}

/**
 * 读取持久化流程时做容错恢复。
 * 刷新会中断模型请求，running 不能伪装成 success；保留已完成步骤并标出中断点。
 */
export function sanitizeLabFlow(raw: unknown): LabFlowState {
  const record = asRecord(raw)
  if (!record) return createLabFlow()

  const nodesRaw = asRecord(record.nodes) ?? {}
  const nodes = {} as Record<LabNodeId, LabNodeState>

  for (const nodeId of LAB_NODE_IDS) {
    const nodeRaw = asRecord(nodesRaw[nodeId])
    if (!nodeRaw) {
      nodes[nodeId] = createNode(nodeId)
      continue
    }

    let status = asNodeStatus(nodeRaw.status)
    let error = asText(nodeRaw.error)
    if (status === 'running') {
      status = 'error'
      error = '页面刷新中断，请重新运行此步'
    }

    const substepsRaw = Array.isArray(nodeRaw.substeps) ? nodeRaw.substeps : []
    const substeps = LAB_SUBSTEPS[nodeId].map((definition): LabSubstep => {
      const saved = substepsRaw
        .map((item) => asRecord(item))
        .find((item): item is Record<string, unknown> => item?.id === definition.id)
      if (!saved) return createSubstep(definition)

      let substepStatus = asSubstepStatus(saved.status)
      let detail = asText(saved.detail)
      if (substepStatus === 'running') {
        substepStatus = 'canceled'
        detail = '页面刷新中断'
      }

      return {
        ...definition,
        status: substepStatus,
        startedAt: asNumber(saved.startedAt),
        finishedAt: asNumber(saved.finishedAt),
        detail,
        done: asNumber(saved.done),
        total: asNumber(saved.total),
      }
    })

    nodes[nodeId] = {
      status,
      startedAt: asNumber(nodeRaw.startedAt),
      finishedAt: asNumber(nodeRaw.finishedAt),
      error,
      substeps,
    }
  }

  return {
    nodes,
    selected: asNodeId(record.selected) ?? 'source',
    // 刷新后没有真实运行中的请求，active 必须清空。
    active: null,
  }
}

export function runningSubstep(node: LabNodeState): LabSubstep | null {
  return node.substeps.find((substep) => substep.status === 'running') ?? null
}

export function formatDuration(ms: number): string {
  const safe = Math.max(0, ms)
  if (safe < 1000) return `${Math.round(safe)}ms`
  if (safe < 60_000) return `${(safe / 1000).toFixed(1)}s`
  const seconds = Math.floor(safe / 1000)
  return `${Math.floor(seconds / 60)}m${String(seconds % 60).padStart(2, '0')}s`
}

export interface LabNodeSummaryInput {
  link: string
  manualSource: boolean
  note: { title: string; images: readonly unknown[] } | null
  vision: { images: NoteImageContent[]; warnings: string[] } | null
  content: ParsedNoteContent | null
  pages: number
  selectedCardName: string | null
  selectedCandidateName: string | null
  characterSkipped?: boolean
  characterDirty?: boolean
  storyboard: { pages: number; panels: number } | null
  projectName: string | null
}

/** 节点卡片的一行摘要。所有值都从当前领域状态派生，编辑后会立即更新。 */
export function describeNode(node: LabNodeId, input: LabNodeSummaryInput): string {
  switch (node) {
    case 'source':
      if (input.manualSource) return '手动文案'
      if (input.note) {
        const title = input.note.title.trim() || '未命名笔记'
        return `${title} · ${input.note.images.length} 张图`
      }
      return input.link.trim() ? '待解析' : '粘贴链接开始'

    case 'vision': {
      if (input.manualSource) return '使用手动文案，已跳过'
      if (!input.vision) return '等待读取笔记'
      const textBlocks = input.vision.images.reduce((sum, image) => sum + image.textBlocks.length, 0)
      const warnings = input.vision.warnings.length
      return `${input.vision.images.length} 张图 · ${textBlocks} 段文字${warnings > 0 ? ` · ${warnings} 个警告` : ''}`
    }

    case 'content': {
      if (!input.content) return '等待图文解析'
      const selected = input.content.segments.filter((segment) => segment.selected).length
      return `${selected}/${input.content.segments.length} 段选中 · 预计 ${input.pages} 页`
    }

    case 'character': {
      if (input.selectedCardName) return `角色卡：${input.selectedCardName}`
      if (input.selectedCandidateName) return `AI 角色：${input.selectedCandidateName}`
      if (input.characterSkipped) return '让 AI 决定'
      if (!input.content) return '等待内容整理'
      const candidates = input.content.characters.length
      return candidates > 0 ? `${candidates} 个候选 · 可跳过` : '没有候选 · 可跳过'
    }

    case 'storyboard':
      if (input.characterDirty) return '角色已更改 · 需重新生成'
      return input.storyboard ? `${input.storyboard.pages} 页 · ${input.storyboard.panels} 格` : '等待生成'

    case 'save':
      return input.projectName ? `《${input.projectName}》已创建` : '生成后自动保存'

    case 'done':
      return input.projectName ? '可进入生图工作台' : '等待完成'
  }
}
