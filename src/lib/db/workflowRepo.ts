/** 工作流仓储：定义与运行分开存；运行读回时把中断的 running 收窄成 error。 */
import type {
  AssetLicense,
  WorkflowDefinition,
  WorkflowEdge,
  WorkflowNode,
  WorkflowNodeState,
  WorkflowNodeStatus,
  WorkflowNodeType,
  WorkflowRun,
} from '../content/types'
import { getDB } from './core.ts'

const NODE_TYPES: readonly WorkflowNodeType[] = [
  'start',
  'end',
  'llm',
  'image',
  'human',
  'tool',
  'condition',
  'iteration',
  'code',
]

const NODE_STATUSES: readonly WorkflowNodeStatus[] = [
  'idle',
  'running',
  'waiting_human',
  'success',
  'warning',
  'error',
  'skipped',
]

const RUN_STATUSES = ['idle', 'running', 'waiting_human', 'success', 'error', 'canceled'] as const
const DEFINITION_STATUSES = ['draft', 'approved', 'archived'] as const
const LICENSES: readonly AssetLicense[] = ['owned', 'licensed', 'generated', 'unknown']

export const INTERRUPTED_RUN_ERROR = '运行中断：页面刷新后未恢复'
export const INTERRUPTED_NODE_ERROR = '节点中断：页面刷新后未恢复'

function asRecord(raw: unknown): Record<string, unknown> | null {
  return typeof raw === 'object' && raw !== null && !Array.isArray(raw) ? (raw as Record<string, unknown>) : null
}

function text(raw: unknown): string {
  return typeof raw === 'string' ? raw : ''
}

function trimmed(raw: unknown, max = 120): string {
  return typeof raw === 'string' ? raw.trim().slice(0, max) : ''
}

function oneOf<T extends string>(raw: unknown, allowed: readonly T[], fallback: T): T {
  return typeof raw === 'string' && (allowed as readonly string[]).includes(raw) ? (raw as T) : fallback
}

function finiteNumber(raw: unknown, fallback: number): number {
  return typeof raw === 'number' && Number.isFinite(raw) ? raw : fallback
}

function nullableNumber(raw: unknown): number | null {
  return typeof raw === 'number' && Number.isFinite(raw) ? raw : null
}

function nullableId(raw: unknown): string | null {
  const value = trimmed(raw)
  return value || null
}

function uniqueStrings(raw: unknown, cap: number): string[] {
  if (!Array.isArray(raw)) return []
  const values: string[] = []
  for (const item of raw) {
    const value = trimmed(item)
    if (!value || values.includes(value)) continue
    values.push(value)
    if (values.length >= cap) break
  }
  return values
}

function sanitizeNode(raw: unknown, index: number): WorkflowNode | null {
  const record = asRecord(raw)
  if (!record) return null
  const position = asRecord(record.position)
  return {
    id: trimmed(record.id) || `node-${index + 1}`,
    type: oneOf(record.type, NODE_TYPES, 'tool'),
    title: trimmed(record.title, 80) || `节点 ${index + 1}`,
    description: text(record.description),
    config: asRecord(record.config) ?? {},
    position: {
      x: finiteNumber(position?.x, 0),
      y: finiteNumber(position?.y, 0),
    },
  }
}

function sanitizeEdge(raw: unknown, index: number): WorkflowEdge | null {
  const record = asRecord(raw)
  if (!record) return null
  const source = trimmed(record.source)
  const target = trimmed(record.target)
  if (!source || !target) return null
  return {
    id: trimmed(record.id) || `edge-${index + 1}`,
    source,
    target,
    sourceHandle: nullableId(record.sourceHandle),
    targetHandle: nullableId(record.targetHandle),
  }
}

export function sanitizeWorkflowDefinition(raw: unknown): WorkflowDefinition | null {
  const record = asRecord(raw)
  if (!record) return null
  const id = trimmed(record.id)
  if (!id) return null
  const now = Date.now()
  const createdAt = finiteNumber(record.createdAt, now)
  const nodes: WorkflowNode[] = []
  if (Array.isArray(record.nodes)) {
    for (const [index, item] of record.nodes.entries()) {
      const node = sanitizeNode(item, index)
      if (node) nodes.push(node)
    }
  }
  const edges: WorkflowEdge[] = []
  if (Array.isArray(record.edges)) {
    for (const [index, item] of record.edges.entries()) {
      const edge = sanitizeEdge(item, index)
      if (edge) edges.push(edge)
    }
  }
  return {
    id,
    workspaceId: trimmed(record.workspaceId) || 'local',
    createdBy: trimmed(record.createdBy) || 'local',
    updatedBy: trimmed(record.updatedBy) || 'local',
    visibility: oneOf(record.visibility, ['private', 'workspace', 'public'] as const, 'private'),
    name: trimmed(record.name, 80) || '未命名工作流',
    version: Math.max(1, Math.trunc(finiteNumber(record.version, 1))),
    schemaVersion: Math.max(1, Math.trunc(finiteNumber(record.schemaVersion, 1))),
    status: oneOf(record.status, DEFINITION_STATUSES, 'draft'),
    license: oneOf(record.license, LICENSES, 'unknown'),
    nodes,
    edges,
    inputs: uniqueStrings(record.inputs, 40),
    outputs: uniqueStrings(record.outputs, 40),
    createdAt,
    updatedAt: Math.max(createdAt, finiteNumber(record.updatedAt, createdAt)),
  }
}

function sanitizeNodeState(raw: unknown, recoverInterrupted: boolean): WorkflowNodeState | null {
  const record = asRecord(raw)
  if (!record) return null
  const rawStatus = oneOf(record.status, NODE_STATUSES, 'idle')
  const interrupted = recoverInterrupted && rawStatus === 'running'
  const status: WorkflowNodeStatus = interrupted ? 'error' : rawStatus
  return {
    status,
    startedAt: nullableNumber(record.startedAt),
    finishedAt: nullableNumber(record.finishedAt),
    error: interrupted ? (nullableId(record.error) ?? INTERRUPTED_NODE_ERROR) : nullableId(record.error),
    summary: text(record.summary),
    output: record.output ?? null,
  }
}

export interface SanitizeWorkflowRunOptions {
  /** 读回时默认把停留于 running 的运行和节点标成 error；保存进行中的运行要显式关掉。 */
  recoverInterrupted?: boolean
}

export function sanitizeWorkflowRun(raw: unknown, options: SanitizeWorkflowRunOptions = {}): WorkflowRun | null {
  const record = asRecord(raw)
  if (!record) return null
  const id = trimmed(record.id)
  const postId = trimmed(record.postId)
  const workflowId = trimmed(record.workflowId)
  if (!id || !postId || !workflowId) return null

  const recoverInterrupted = options.recoverInterrupted ?? true
  const rawStatus = oneOf(record.status, RUN_STATUSES, 'idle')
  const interrupted = recoverInterrupted && rawStatus === 'running'
  const status: WorkflowRun['status'] = interrupted ? 'error' : rawStatus

  const nodeStates: Record<string, WorkflowNodeState> = {}
  const rawStates = asRecord(record.nodeStates)
  if (rawStates) {
    for (const [nodeId, value] of Object.entries(rawStates)) {
      const state = sanitizeNodeState(value, recoverInterrupted)
      if (state) nodeStates[nodeId] = state
    }
  }

  const now = Date.now()
  const createdAt = finiteNumber(record.createdAt, now)
  return {
    id,
    postId,
    workflowId,
    workflowVersion: Math.max(1, Math.trunc(finiteNumber(record.workflowVersion, 1))),
    status,
    nodeStates,
    currentNodeId: nullableId(record.currentNodeId),
    startedAt: nullableNumber(record.startedAt),
    finishedAt: nullableNumber(record.finishedAt),
    error: interrupted ? (nullableId(record.error) ?? INTERRUPTED_RUN_ERROR) : nullableId(record.error),
    createdAt,
    updatedAt: Math.max(createdAt, finiteNumber(record.updatedAt, createdAt)),
  }
}

export async function saveWorkflowDefinition(definition: WorkflowDefinition): Promise<WorkflowDefinition> {
  const clean = sanitizeWorkflowDefinition(definition)
  if (!clean) throw new Error('工作流定义不合法，未保存')
  const db = await getDB()
  const tx = db.transaction('workflowDefinitions', 'readwrite')
  const store = tx.objectStore('workflowDefinitions')
  const existing = await store.get(clean.id)
  const next: WorkflowDefinition = {
    ...clean,
    createdAt: existing ? finiteNumber(existing.createdAt, clean.createdAt) : clean.createdAt,
    updatedAt: Date.now(),
  }
  await store.put(next)
  await tx.done
  return next
}

export async function getWorkflowDefinition(id: string): Promise<WorkflowDefinition | null> {
  return sanitizeWorkflowDefinition(await (await getDB()).get('workflowDefinitions', id))
}

export async function listWorkflowDefinitions(): Promise<WorkflowDefinition[]> {
  const rows = await (await getDB()).getAllFromIndex('workflowDefinitions', 'by-updated')
  return rows
    .map(sanitizeWorkflowDefinition)
    .filter((definition): definition is WorkflowDefinition => definition !== null)
    .reverse()
}

export async function saveWorkflowRun(run: WorkflowRun): Promise<WorkflowRun> {
  // 进行中的运行允许落库；只有读回时才把遗留的 running 视为中断。
  const clean = sanitizeWorkflowRun(run, { recoverInterrupted: false })
  if (!clean) throw new Error('工作流运行不合法，未保存')
  const db = await getDB()
  const tx = db.transaction('workflowRuns', 'readwrite')
  const store = tx.objectStore('workflowRuns')
  const existing = await store.get(clean.id)
  const next: WorkflowRun = {
    ...clean,
    createdAt: existing ? finiteNumber(existing.createdAt, clean.createdAt) : clean.createdAt,
    updatedAt: Date.now(),
  }
  await store.put(next)
  await tx.done
  return next
}

export async function getWorkflowRun(id: string): Promise<WorkflowRun | null> {
  return sanitizeWorkflowRun(await (await getDB()).get('workflowRuns', id))
}

export async function listWorkflowRunsByPost(postId: string): Promise<WorkflowRun[]> {
  const rows = await (await getDB()).getAllFromIndex('workflowRuns', 'by-post', postId)
  return rows
    .map((run) => sanitizeWorkflowRun(run))
    .filter((run): run is WorkflowRun => run !== null)
    .sort((left, right) => right.updatedAt - left.updatedAt)
}
