/**
 * M1 工作流运行时：单步执行、人工暂停/恢复、失败重试和刷新恢复。
 * 运行时只负责节点顺序与状态；模型调用由集成层注册的执行器完成。
 */

import { AppError } from '../../errors.ts'
import type {
  ContentPost,
  NodeResult,
  WorkflowDefinition,
  WorkflowEvent,
  WorkflowNode,
  WorkflowNodeState,
  WorkflowNodeStatus,
  WorkflowRun,
} from '../types.ts'
import { getExecutor, type NodeRegistry } from './registry.ts'

export const RUN_INTERRUPTED_MESSAGE = '页面刷新中断，请重试'

const NODE_STATUSES: readonly WorkflowNodeStatus[] = [
  'idle',
  'running',
  'waiting_human',
  'success',
  'warning',
  'error',
  'skipped',
]

const RUN_STATUSES: readonly WorkflowRun['status'][] = [
  'idle',
  'running',
  'waiting_human',
  'success',
  'error',
  'canceled',
]

const RESULT_STATUSES: readonly NodeResult['status'][] = ['success', 'warning', 'waiting_human', 'error', 'skipped']

type Clock = number | (() => number)

export interface CreateWorkflowRunInput {
  postId: string
  definition: WorkflowDefinition
  id?: string
  now?: number
}

export interface RunNextNodeInput {
  definition: WorkflowDefinition
  run: WorkflowRun
  post: ContentPost
  registry: NodeRegistry
  signal?: AbortSignal
  emit?: (event: WorkflowEvent) => void
  savePost?: (post: ContentPost) => unknown
  saveRun?: (run: WorkflowRun) => unknown
  /** 测试可传函数推进时钟；默认 Date.now。 */
  now?: Clock
}

export interface RunNextNodeResult {
  run: WorkflowRun
  post: ContentPost
  nodeId: string | null
  result: NodeResult | null
  events: WorkflowEvent[]
}

export interface RetryNodeOptions {
  definition?: WorkflowDefinition
  now?: number
}

function randomId(): string {
  const cryptoApi = globalThis.crypto
  if (cryptoApi && typeof cryptoApi.randomUUID === 'function') return cryptoApi.randomUUID()
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

function readClock(clock: Clock | undefined): number {
  if (typeof clock === 'function') {
    const value = clock()
    return Number.isFinite(value) ? value : Date.now()
  }
  return typeof clock === 'number' && Number.isFinite(clock) ? clock : Date.now()
}

function finiteOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function errorMessage(cause: unknown): string {
  if (cause instanceof Error && cause.message) return cause.message
  return '节点执行失败'
}

/** 把异常整理成结构化错误结果，保证节点详情能展示具体字段而不是只有一行文案。 */
function errorOutput(cause: unknown): Record<string, unknown> {
  if (cause instanceof AppError) {
    return {
      kind: cause.kind,
      ...(cause.status !== undefined ? { status: cause.status } : {}),
      message: cause.message,
      ...(cause.detail ? { detail: cause.detail } : {}),
    }
  }
  if (cause instanceof Error) {
    return { name: cause.name, message: cause.message }
  }
  return { message: String(cause) }
}

function createIdleNodeState(): WorkflowNodeState {
  return {
    status: 'idle',
    startedAt: null,
    finishedAt: null,
    error: null,
    summary: '',
    output: null,
  }
}

function isNodeStatus(value: unknown): value is WorkflowNodeStatus {
  return typeof value === 'string' && (NODE_STATUSES as readonly string[]).includes(value)
}

function isRunStatus(value: unknown): value is WorkflowRun['status'] {
  return typeof value === 'string' && (RUN_STATUSES as readonly string[]).includes(value)
}

function isResultStatus(value: unknown): value is NodeResult['status'] {
  return typeof value === 'string' && (RESULT_STATUSES as readonly string[]).includes(value)
}

function normalizeNodeState(raw: WorkflowNodeState | undefined): WorkflowNodeState {
  if (!raw || typeof raw !== 'object') return createIdleNodeState()
  return {
    status: isNodeStatus(raw.status) ? raw.status : 'idle',
    startedAt: finiteOrNull(raw.startedAt),
    finishedAt: finiteOrNull(raw.finishedAt),
    error: typeof raw.error === 'string' && raw.error ? raw.error : null,
    summary: typeof raw.summary === 'string' ? raw.summary : '',
    output: raw.output ?? null,
  }
}

export function createWorkflowRun(input: CreateWorkflowRunInput): WorkflowRun {
  const now = typeof input.now === 'number' && Number.isFinite(input.now) ? input.now : Date.now()
  const postId = input.postId.trim()
  if (!postId) throw new Error('创建工作流运行需要 postId')
  const nodeStates: Record<string, WorkflowNodeState> = {}
  for (const node of input.definition.nodes) nodeStates[node.id] = createIdleNodeState()
  return {
    id: input.id?.trim() || `run-${randomId()}`,
    postId,
    workflowId: input.definition.id,
    workflowVersion: input.definition.version,
    status: 'idle',
    nodeStates,
    currentNodeId: null,
    startedAt: null,
    finishedAt: null,
    error: null,
    createdAt: now,
    updatedAt: now,
  }
}

/** 事件 reducer：纯函数，始终返回新的运行快照。 */
export function applyWorkflowEvent(run: WorkflowRun, event: WorkflowEvent): WorkflowRun {
  const at = typeof event.at === 'number' && Number.isFinite(event.at) ? event.at : Date.now()
  const nodeId = event.nodeId
  const current = nodeId ? (run.nodeStates[nodeId] ?? createIdleNodeState()) : null
  const withNode = (patch: Partial<WorkflowNodeState>): Record<string, WorkflowNodeState> => {
    if (!nodeId) return run.nodeStates
    return {
      ...run.nodeStates,
      [nodeId]: { ...(current ?? createIdleNodeState()), ...patch },
    }
  }

  switch (event.type) {
    case 'run/start':
      return {
        ...run,
        status: 'running',
        startedAt: run.startedAt ?? at,
        finishedAt: null,
        error: null,
        currentNodeId: nodeId ?? run.currentNodeId,
        updatedAt: at,
      }
    case 'node/start':
      if (!nodeId) return run
      return {
        ...run,
        status: 'running',
        startedAt: run.startedAt ?? at,
        finishedAt: null,
        error: null,
        currentNodeId: nodeId,
        updatedAt: at,
        nodeStates: withNode({
          status: 'running',
          startedAt: at,
          finishedAt: null,
          error: null,
          output: null,
          summary: event.summary ?? current?.summary ?? '',
        }),
      }
    case 'node/progress': {
      if (!nodeId) return run
      const progressSummary = event.progress ? `${event.progress.done}/${event.progress.total}` : undefined
      const status = current?.status === 'idle' ? 'running' : (current?.status ?? 'running')
      return {
        ...run,
        status: run.status === 'waiting_human' ? run.status : 'running',
        startedAt: run.startedAt ?? at,
        currentNodeId: nodeId,
        updatedAt: at,
        nodeStates: withNode({
          status,
          startedAt: current?.startedAt ?? at,
          summary: event.summary ?? event.message ?? progressSummary ?? current?.summary ?? '',
          output: event.output !== undefined ? event.output : (current?.output ?? null),
        }),
      }
    }
    case 'node/waiting_human':
      if (!nodeId) return run
      return {
        ...run,
        status: 'waiting_human',
        startedAt: run.startedAt ?? at,
        finishedAt: null,
        error: null,
        currentNodeId: nodeId,
        updatedAt: at,
        nodeStates: withNode({
          status: 'waiting_human',
          startedAt: current?.startedAt ?? at,
          finishedAt: null,
          error: null,
          summary: event.summary ?? event.message ?? current?.summary ?? '',
          output: event.output !== undefined ? event.output : (current?.output ?? null),
        }),
      }
    case 'node/success':
      if (!nodeId) return run
      return {
        ...run,
        status: run.status === 'success' ? 'success' : 'running',
        startedAt: run.startedAt ?? at,
        finishedAt: null,
        error: null,
        currentNodeId: nodeId,
        updatedAt: at,
        nodeStates: withNode({
          status: 'success',
          startedAt: current?.startedAt ?? at,
          finishedAt: at,
          error: null,
          summary: event.summary ?? event.message ?? current?.summary ?? '',
          output: event.output !== undefined ? event.output : (current?.output ?? null),
        }),
      }
    case 'node/warning':
      if (!nodeId) return run
      return {
        ...run,
        status: run.status === 'success' ? 'success' : 'running',
        startedAt: run.startedAt ?? at,
        finishedAt: null,
        error: null,
        currentNodeId: nodeId,
        updatedAt: at,
        nodeStates: withNode({
          status: 'warning',
          startedAt: current?.startedAt ?? at,
          finishedAt: at,
          error: null,
          summary: event.summary ?? event.message ?? current?.summary ?? '',
          output: event.output !== undefined ? event.output : (current?.output ?? null),
        }),
      }
    case 'node/error': {
      if (!nodeId) return run
      const message = event.message ?? event.summary ?? current?.error ?? '节点运行失败'
      return {
        ...run,
        status: 'error',
        startedAt: run.startedAt ?? at,
        finishedAt: at,
        error: message,
        currentNodeId: nodeId,
        updatedAt: at,
        nodeStates: withNode({
          status: 'error',
          startedAt: current?.startedAt ?? at,
          finishedAt: at,
          error: message,
          summary: event.summary ?? current?.summary ?? '',
          output: event.output !== undefined ? event.output : (current?.output ?? null),
        }),
      }
    }
    case 'node/skipped':
      if (!nodeId) return run
      return {
        ...run,
        status: run.status === 'success' ? 'success' : 'running',
        startedAt: run.startedAt ?? at,
        finishedAt: null,
        error: null,
        currentNodeId: nodeId,
        updatedAt: at,
        nodeStates: withNode({
          status: 'skipped',
          startedAt: current?.startedAt ?? at,
          finishedAt: at,
          error: null,
          summary: event.summary ?? event.message ?? current?.summary ?? '',
          output: event.output !== undefined ? event.output : (current?.output ?? null),
        }),
      }
    case 'run/done':
      return {
        ...run,
        status: 'success',
        finishedAt: at,
        error: null,
        currentNodeId: null,
        updatedAt: at,
      }
    case 'run/error': {
      const message = event.message ?? event.summary ?? run.error ?? '工作流运行失败'
      return {
        ...run,
        status: 'error',
        finishedAt: at,
        error: message,
        updatedAt: at,
        nodeStates: nodeId
          ? withNode({
              status: 'error',
              startedAt: current?.startedAt ?? at,
              finishedAt: at,
              error: message,
            })
          : run.nodeStates,
      }
    }
    default:
      return run
  }
}

/**
 * 读回运行记录时做恢复：
 * 停留于 running 的运行/节点视为刷新中断，标成 error；已完成和等待人工的状态保留。
 */
export function sanitizeWorkflowRun(run: WorkflowRun, definition?: WorkflowDefinition, now = Date.now()): WorkflowRun {
  const at = Number.isFinite(now) ? now : Date.now()
  const sourceStates = run.nodeStates ?? {}
  const nodeIds = definition ? definition.nodes.map((node) => node.id) : Object.keys(sourceStates)
  const nodeStates: Record<string, WorkflowNodeState> = {}
  let interruptedNodeId: string | null = null

  for (const nodeId of nodeIds) {
    const normalized = normalizeNodeState(sourceStates[nodeId])
    if (normalized.status === 'running') {
      interruptedNodeId = interruptedNodeId ?? nodeId
      nodeStates[nodeId] = {
        ...normalized,
        status: 'error',
        finishedAt: normalized.finishedAt ?? at,
        error: RUN_INTERRUPTED_MESSAGE,
      }
    } else {
      nodeStates[nodeId] = normalized
    }
  }

  const rawStatus = isRunStatus(run.status) ? run.status : 'idle'
  const interrupted = interruptedNodeId !== null || rawStatus === 'running'
  let status: WorkflowRun['status'] = rawStatus
  let error = typeof run.error === 'string' && run.error ? run.error : null
  let finishedAt = finiteOrNull(run.finishedAt)

  if (interrupted && status !== 'canceled') {
    status = 'error'
    if (rawStatus === 'running' || !error) error = RUN_INTERRUPTED_MESSAGE
    finishedAt = finishedAt ?? at
  }

  const waitingNodeId = nodeIds.find((nodeId) => nodeStates[nodeId]?.status === 'waiting_human') ?? null
  if (status !== 'error' && status !== 'success' && status !== 'canceled' && waitingNodeId) {
    status = 'waiting_human'
  }

  let currentNodeId = run.currentNodeId ?? null
  if (currentNodeId && !nodeStates[currentNodeId]) currentNodeId = waitingNodeId ?? interruptedNodeId
  if (status === 'waiting_human') currentNodeId = waitingNodeId
  if (status === 'success') currentNodeId = null
  if (status === 'error' && !currentNodeId) currentNodeId = interruptedNodeId
  if (status !== 'error' && status !== 'success') finishedAt = null
  if (status !== 'error') error = null

  const changed = status !== rawStatus || interrupted
  return {
    ...run,
    status,
    nodeStates,
    currentNodeId,
    startedAt: finiteOrNull(run.startedAt),
    finishedAt,
    error,
    workflowVersion:
      typeof run.workflowVersion === 'number' && Number.isFinite(run.workflowVersion) ? run.workflowVersion : 1,
    updatedAt: changed ? at : (finiteOrNull(run.updatedAt) ?? at),
  }
}

/** 下一个节点：currentNodeId 为空时从 start 或无入边的根节点开始。 */
export function nextNodeId(definition: WorkflowDefinition, currentNodeId: string | null): string | null {
  if (definition.nodes.length === 0) return null
  if (!currentNodeId) {
    const start = definition.nodes.find((node) => node.type === 'start')
    if (start) return start.id
    const targets = new Set(definition.edges.map((edge) => edge.target))
    return definition.nodes.find((node) => !targets.has(node.id))?.id ?? definition.nodes[0]?.id ?? null
  }
  const edge = definition.edges.find((candidate) => candidate.source === currentNodeId)
  return edge?.target ?? null
}

export function missingExecutorMessage(node: WorkflowNode): string {
  const label =
    node.type === 'llm' ? 'LLM executor' : node.type === 'image' ? 'IMAGE executor' : `${node.type} executor`
  return `${label} 未注册：节点「${node.title}」(${node.id})。请由集成层注册后再运行。`
}

/** 执行下一个节点；一次只执行一个节点。 */
export async function runNextNode(input: RunNextNodeInput): Promise<RunNextNodeResult> {
  let run = input.run
  let post = input.post
  const events: WorkflowEvent[] = []
  const emit = (event: WorkflowEvent): void => {
    run = applyWorkflowEvent(run, event)
    events.push(event)
    input.emit?.(event)
  }
  const done = (nodeId: string | null, result: NodeResult | null): RunNextNodeResult => ({
    run,
    post,
    nodeId,
    result,
    events,
  })

  if (
    run.status === 'waiting_human' ||
    run.status === 'success' ||
    run.status === 'error' ||
    run.status === 'canceled'
  ) {
    return done(null, null)
  }

  const currentId = run.currentNodeId
  let targetId: string | null
  if (currentId) {
    const currentState = run.nodeStates[currentId]
    if (!currentState || currentState.status === 'idle') {
      targetId = currentId
    } else if (
      currentState.status === 'running' ||
      currentState.status === 'waiting_human' ||
      currentState.status === 'error'
    ) {
      return done(null, null)
    } else {
      targetId = nextNodeId(input.definition, currentId)
      if (!targetId) {
        emit({ type: 'run/done', at: readClock(input.now) })
        return done(null, null)
      }
    }
  } else {
    targetId = nextNodeId(input.definition, null)
  }

  if (!targetId) {
    const at = readClock(input.now)
    if (input.definition.nodes.length === 0) {
      emit({ type: 'run/error', message: '工作流没有可执行节点', at })
    } else {
      emit({ type: 'run/done', at })
    }
    return done(null, null)
  }

  const node = input.definition.nodes.find((candidate) => candidate.id === targetId)
  if (!node) {
    emit({
      type: 'run/error',
      message: `工作流节点不存在：${targetId}`,
      at: readClock(input.now),
    })
    return done(targetId, null)
  }

  const executor = getExecutor(input.registry, node.type)
  if (!executor) {
    const message = missingExecutorMessage(node)
    emit({ type: 'node/start', nodeId: node.id, at: readClock(input.now) })
    const output = { kind: 'missing_executor', message }
    emit({ type: 'node/error', nodeId: node.id, message, output, at: readClock(input.now) })
    return done(node.id, { status: 'error', error: message, output })
  }

  emit({ type: 'node/start', nodeId: node.id, at: readClock(input.now) })
  const context = {
    post,
    run,
    definition: input.definition,
    signal: input.signal ?? new AbortController().signal,
    emit,
    savePost: async (next: ContentPost): Promise<void> => {
      post = next
      if (input.savePost) await input.savePost(next)
    },
    saveRun: async (next: WorkflowRun): Promise<void> => {
      run = next
      if (input.saveRun) await input.saveRun(next)
    },
  }

  let result: NodeResult
  try {
    const raw = await executor.run(node, context)
    if (!raw || !isResultStatus(raw.status)) throw new Error('执行器没有返回有效的节点结果')
    result = raw
  } catch (cause) {
    const message = input.signal?.aborted ? '运行已取消' : errorMessage(cause)
    result = { status: 'error', error: message, output: errorOutput(cause) }
  }

  const finishedAt = readClock(input.now)
  const requiresHuman = node.type === 'human' || node.config.humanGate === true
  if (result.status === 'success' && requiresHuman) {
    emit({
      type: 'node/waiting_human',
      nodeId: node.id,
      summary: result.summary ?? '等待人工确认',
      output: result.output,
      at: finishedAt,
    })
    return done(node.id, result)
  }

  switch (result.status) {
    case 'waiting_human':
      emit({
        type: 'node/waiting_human',
        nodeId: node.id,
        summary: result.summary ?? '等待人工确认',
        output: result.output,
        at: finishedAt,
      })
      return done(node.id, result)
    case 'error': {
      const message = result.error ?? result.summary ?? '节点运行失败'
      emit({
        type: 'node/error',
        nodeId: node.id,
        message,
        summary: result.summary,
        output: result.output,
        at: finishedAt,
      })
      return done(node.id, result)
    }
    case 'warning':
      emit({
        type: 'node/warning',
        nodeId: node.id,
        summary: result.summary,
        output: result.output,
        at: finishedAt,
      })
      break
    case 'skipped':
      emit({
        type: 'node/skipped',
        nodeId: node.id,
        summary: result.summary,
        output: result.output,
        at: finishedAt,
      })
      break
    case 'success':
      emit({
        type: 'node/success',
        nodeId: node.id,
        summary: result.summary,
        output: result.output,
        at: finishedAt,
      })
      break
  }

  if (run.status === 'running' && nextNodeId(input.definition, node.id) === null) {
    emit({ type: 'run/done', at: readClock(input.now) })
  } else if (run.status === 'running') {
    // 单步运行：本节点成功但还有下游，运行回到 idle，等待下一次单步执行。
    run = { ...run, status: 'idle', currentNodeId: node.id }
  }

  return done(node.id, result)
}

/** 人工确认：等待中的节点转为 success，运行回到可继续的 idle。 */
export function confirmNode(run: WorkflowRun, nodeId: string, now = Date.now()): WorkflowRun {
  const state = run.nodeStates[nodeId]
  if (!state) throw new Error(`节点不存在：${nodeId}`)
  if (state.status !== 'waiting_human') throw new Error(`节点未在等待人工确认：${nodeId}`)
  const at = Number.isFinite(now) ? now : Date.now()
  return {
    ...run,
    status: 'idle',
    currentNodeId: nodeId,
    finishedAt: null,
    error: null,
    updatedAt: at,
    nodeStates: {
      ...run.nodeStates,
      [nodeId]: {
        ...state,
        status: 'success',
        finishedAt: at,
        error: null,
        summary: state.summary || '人工确认通过',
      },
    },
  }
}

/** 重试节点：重置该节点和其下游，运行回到 idle，等待再次单步执行。 */
export function retryNode(run: WorkflowRun, nodeId: string, options: RetryNodeOptions = {}): WorkflowRun {
  if (!run.nodeStates[nodeId]) throw new Error(`节点不存在：${nodeId}`)
  const at = typeof options.now === 'number' && Number.isFinite(options.now) ? options.now : Date.now()
  const nodeStates: Record<string, WorkflowNodeState> = {
    ...run.nodeStates,
    [nodeId]: createIdleNodeState(),
  }

  if (options.definition) {
    for (const downstreamId of downstreamNodeIds(options.definition, nodeId)) {
      if (downstreamId === nodeId) continue
      nodeStates[downstreamId] = createIdleNodeState()
    }
  }

  return {
    ...run,
    status: 'idle',
    nodeStates,
    currentNodeId: nodeId,
    finishedAt: null,
    error: null,
    updatedAt: at,
  }
}

function downstreamNodeIds(definition: WorkflowDefinition, startId: string): string[] {
  const visited = new Set<string>()
  const queue: string[] = [startId]
  while (queue.length > 0) {
    const current = queue.shift()
    if (current === undefined) break
    for (const edge of definition.edges) {
      if (edge.source !== current || visited.has(edge.target)) continue
      visited.add(edge.target)
      queue.push(edge.target)
    }
  }
  return [...visited]
}
