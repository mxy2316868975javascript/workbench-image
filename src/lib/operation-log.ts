/**
 * 全局操作日志的纯数据层：类型、脱敏、截断、筛选/分组，以及与请求库解耦的 tracer 注册表。
 * 不依赖 React、store 或 IndexedDB，便于在 lib 与测试中复用。
 */
import type { UsageInfo } from './types'

export type OperationWorkspace = 'image' | 'manga' | 'reverse' | 'image-reverse' | 'ip' | 'garment' | 'settings' | 'system'
export type OperationKind =
  | 'image.generate'
  | 'image.edit'
  | 'vision.single'
  | 'vision.group'
  | 'text.article'
  | 'text.visuals'
  | 'text.script'
  | 'text.storyboard'
  | 'text.plan'
  | 'text.composition'
  | 'text.comic'
  | 'vision.qa'
  | 'vision.garment'
  | 'text.garment'
  | 'text.chat'
  | 'probe.models'
export type OperationStatus = 'queued' | 'running' | 'success' | 'error' | 'cancelled' | 'interrupted'
export type OperationLevel = 'debug' | 'info' | 'success' | 'warn' | 'error'
export type OperationModelSource = 'main-settings' | 'manga-settings' | 'vision-settings' | 'garment-settings' | 'fallback-text'
export type OperationTransport = 'images' | 'edits' | 'chat' | 'models'

export interface OperationLinks {
  taskId?: string
  imageId?: string
  projectId?: string
  itemId?: string
  characterId?: string
  sceneId?: string
  sectionId?: string
  ipId?: string
}

export interface OperationRequestSummary {
  preview?: string
  chars?: number
  refCount?: number
  imageCount?: number
  maxTokens?: number
  temperature?: number
  messages?: number
}

export interface OperationResultSummary {
  preview?: string
  contentChars?: number
  imageCount?: number
  width?: number
  height?: number
  bytes?: number
  mime?: string
  ttfbMs?: number
  usage?: UsageInfo
  finishReason?: string
}

export interface OperationError {
  message: string
  httpStatus?: number
  code?: string
}

export interface OperationEvent {
  id: string
  t: number
  level: OperationLevel
  phase: string
  message: string
  data?: Record<string, string | number | boolean | null>
  attempt?: number
  progress?: number
}

export interface OperationRecord {
  id: string
  groupId: string
  groupTitle: string
  workspace: OperationWorkspace
  kind: OperationKind
  title: string
  status: OperationStatus
  startedAt: number
  endedAt?: number
  durationMs?: number
  ttfbMs?: number
  attempt?: number
  model?: string
  modelSource?: OperationModelSource
  endpoint?: string
  transport?: OperationTransport
  streaming?: boolean
  request?: OperationRequestSummary
  result?: OperationResultSummary
  error?: OperationError
  progress?: { value: number; phase: string }
  links?: OperationLinks
  events: OperationEvent[]
}

export interface OperationStartInput {
  groupId: string
  groupTitle: string
  workspace: OperationWorkspace
  kind: OperationKind
  title: string
  model?: string
  modelSource?: OperationModelSource
  endpoint?: string
  transport?: OperationTransport
  streaming?: boolean
  attempt?: number
  request?: OperationRequestSummary
  links?: OperationLinks
}

export type OperationResultPatch = Partial<OperationResultSummary>

/** 请求库只需要发事件，不负责结束 operation。 */
export interface OperationTrace {
  readonly id: string
  event(level: OperationLevel, phase: string, message: string, data?: Record<string, unknown>): void
  progress(value: number, phase?: string): void
  attempt(value: number, data?: Record<string, unknown>): void
  result(patch: OperationResultPatch): void
}

/** Store/调用方拿到的可结束句柄。 */
export interface OperationTracer extends OperationTrace {
  finish(patch?: OperationResultPatch): void
  fail(error: unknown, extra?: { httpStatus?: number; code?: string }): void
  cancel(message?: string): void
}

export interface OperationSink {
  start(input: OperationStartInput): OperationTracer
}

export interface OperationFocus {
  imageId?: string
  taskId?: string
  projectId?: string
  itemId?: string
}

export interface OperationFilters {
  workspace: OperationWorkspace | 'all'
  kind: OperationKind | 'all'
  status: OperationStatus | 'all'
  level: OperationLevel | 'all'
  search: string
  onlyErrors: boolean
  focus?: OperationFocus | null
}

export const DEFAULT_OPERATION_FILTERS: OperationFilters = {
  workspace: 'all',
  kind: 'all',
  status: 'all',
  level: 'all',
  search: '',
  onlyErrors: false,
  focus: null,
}

export const MAX_OPERATION_PREVIEW = 240
export const MAX_OPERATION_ERROR = 500
export const MAX_EVENT_DATA_CHARS = 1000
export const MAX_EVENTS_PER_OPERATION = 60
export const MAX_OPERATIONS = 200
export const MAX_OPERATION_EVENTS = 4000
export const OPERATION_RETENTION_MS = 7 * 24 * 60 * 60 * 1000

const WORKSPACES: OperationWorkspace[] = ['image', 'manga', 'reverse', 'image-reverse', 'ip', 'garment', 'settings', 'system']
const KINDS: OperationKind[] = [
  'image.generate',
  'image.edit',
  'vision.single',
  'vision.group',
  'text.article',
  'text.visuals',
  'text.script',
  'text.storyboard',
  'text.chat',
  'probe.models',
]
const STATUSES: OperationStatus[] = ['queued', 'running', 'success', 'error', 'cancelled', 'interrupted']
const LEVELS: OperationLevel[] = ['debug', 'info', 'success', 'warn', 'error']

const LEVEL_RANK: Record<OperationLevel, number> = {
  debug: 0,
  info: 1,
  success: 2,
  warn: 3,
  error: 4,
}

export function createOperationId(prefix = 'op_'): string {
  try {
    return `${prefix}${crypto.randomUUID()}`
  } catch {
    return `${prefix}${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`
  }
}

export function truncateText(value: string, max = MAX_OPERATION_PREVIEW): string {
  const text = value.replace(/\s+/g, ' ').trim()
  if (text.length <= max) return text
  return `${text.slice(0, Math.max(0, max - 1))}…`
}

export function previewText(value: unknown, max = MAX_OPERATION_PREVIEW): string | undefined {
  if (typeof value !== 'string' || !value.trim()) return undefined
  return truncateText(value, max)
}

/** 只从多模态消息里抽文字，避免把 base64 图片写进日志。 */
export function previewContent(value: unknown, max = MAX_OPERATION_PREVIEW): string | undefined {
  if (typeof value === 'string') return previewText(value, max)
  if (!Array.isArray(value)) return undefined
  const parts: string[] = []
  for (const part of value) {
    if (typeof part === 'string') {
      parts.push(part)
      continue
    }
    if (isRecord(part) && typeof part.text === 'string') parts.push(part.text)
  }
  const text = parts.join(' ').trim()
  return text ? truncateText(text, max) : undefined
}

/** 只保留 host + path，去掉 query、hash、用户名和密钥。 */
export function formatEndpoint(baseUrl: string, path = ''): string {
  const base = baseUrl.trim().replace(/\/+$/, '')
  if (!base) return path || '(未配置端点)'
  if (base.startsWith('/')) return `${base}${path}`.split(/[?#]/)[0]
  try {
    const url = new URL(base)
    return `${url.host}${url.pathname.replace(/\/+$/, '')}${path}`
  } catch {
    return `${base}${path}`.split(/[?#]/)[0]
  }
}

export function sanitizeEventData(
  data?: Record<string, unknown>,
): Record<string, string | number | boolean | null> | undefined {
  if (!data) return undefined
  const out: Record<string, string | number | boolean | null> = {}
  let used = 0
  for (const [key, value] of Object.entries(data)) {
    if (used >= MAX_EVENT_DATA_CHARS) break
    let normalized: string | number | boolean | null
    if (value === null || value === undefined) {
      normalized = null
    } else if (typeof value === 'string') {
      normalized = truncateText(value, MAX_OPERATION_PREVIEW)
    } else if (typeof value === 'number' || typeof value === 'boolean') {
      normalized = value
    } else {
      try {
        normalized = truncateText(JSON.stringify(value), 400)
      } catch {
        normalized = '[unserializable]'
      }
    }
    const cost = key.length + String(normalized).length + 4
    if (used + cost > MAX_EVENT_DATA_CHARS) break
    out[key] = normalized
    used += cost
  }
  return Object.keys(out).length > 0 ? out : undefined
}

export function normalizeOperationError(
  error: unknown,
  extra?: { httpStatus?: number; code?: string },
): OperationError {
  const record = isRecord(error) ? error : {}
  const rawMessage =
    typeof record.message === 'string' && record.message
      ? record.message
      : typeof error === 'string' && error
        ? error
        : '未知错误'
  const message = truncateText(rawMessage, MAX_OPERATION_ERROR)
  const statusMatch = /HTTP\s+(\d{3})/i.exec(rawMessage)
  const httpStatus =
    extra?.httpStatus ?? (typeof record.status === 'number' ? record.status : statusMatch ? Number(statusMatch[1]) : undefined)
  const code =
    extra?.code ??
    (typeof record.code === 'string' ? record.code : record.name === 'AbortError' ? 'aborted' : undefined)
  return {
    message,
    ...(httpStatus ? { httpStatus } : {}),
    ...(code ? { code } : {}),
  }
}

/* ---------------- 注册表 ---------------- */

let sink: OperationSink | null = null

export function configureOperationSink(next: OperationSink | null): void {
  sink = next
}

const NOOP_TRACER: OperationTracer = {
  id: 'noop',
  event: () => {},
  progress: () => {},
  attempt: () => {},
  result: () => {},
  finish: () => {},
  fail: () => {},
  cancel: () => {},
}

export function startOperation(input: OperationStartInput): OperationTracer {
  return sink ? sink.start(input) : NOOP_TRACER
}

/* ---------------- 筛选与分组 ---------------- */

export function matchesOperation(operation: OperationRecord, filters: OperationFilters): boolean {
  if (filters.workspace !== 'all' && operation.workspace !== filters.workspace) return false
  if (filters.kind !== 'all' && operation.kind !== filters.kind) return false
  if (filters.status !== 'all' && operation.status !== filters.status) return false
  if (filters.focus && !matchesFocus(operation, filters.focus)) return false
  if (filters.onlyErrors && !isOperationError(operation)) return false
  if (filters.level !== 'all' && !hasLevel(operation, filters.level)) return false
  const keyword = filters.search.trim().toLowerCase()
  if (keyword && !searchHaystack(operation).includes(keyword)) return false
  return true
}

function matchesFocus(operation: OperationRecord, focus: OperationFocus): boolean {
  const links = operation.links ?? {}
  for (const key of ['imageId', 'taskId', 'projectId', 'itemId'] as const) {
    if (focus[key] && links[key] !== focus[key]) return false
  }
  return true
}

export function isOperationError(operation: OperationRecord): boolean {
  return operation.status === 'error' || operation.status === 'interrupted' || !!operation.error
}

function hasLevel(operation: OperationRecord, level: OperationLevel): boolean {
  const threshold = LEVEL_RANK[level]
  if (operation.status === 'error' && threshold <= LEVEL_RANK.error) return true
  return operation.events.some((event) => LEVEL_RANK[event.level] >= threshold)
}

function searchHaystack(operation: OperationRecord): string {
  const parts = [
    operation.groupTitle,
    operation.title,
    operation.model ?? '',
    operation.endpoint ?? '',
    operation.error?.message ?? '',
    operation.request?.preview ?? '',
    operation.result?.preview ?? '',
  ]
  for (const event of operation.events) {
    parts.push(event.message, event.phase)
    if (event.data) parts.push(...Object.values(event.data).map(String))
  }
  return parts.join(' ').toLowerCase()
}

export interface OperationGroup {
  key: string
  title: string
  workspace: OperationWorkspace
  operations: OperationRecord[]
  running: number
  errors: number
  latestAt: number
  progress?: number
}

export function groupOperations(operations: OperationRecord[]): OperationGroup[] {
  const map = new Map<string, OperationRecord[]>()
  for (const operation of operations) {
    const list = map.get(operation.groupId)
    if (list) list.push(operation)
    else map.set(operation.groupId, [operation])
  }
  const groups: OperationGroup[] = []
  for (const [key, list] of map) {
    const sorted = [...list].sort((a, b) => a.startedAt - b.startedAt)
    const active = sorted.filter((item) => item.status === 'running' || item.status === 'queued')
    const running = active.length
    const errors = sorted.filter(isOperationError).length
    const progressValues = active
      .map((item) => item.progress?.value)
      .filter((value): value is number => typeof value === 'number')
    const latestAt = sorted.reduce((max, item) => Math.max(max, item.endedAt ?? item.startedAt), 0)
    groups.push({
      key,
      title: sorted[sorted.length - 1]?.groupTitle || sorted[0]?.title || '未命名操作',
      workspace: sorted[0]?.workspace ?? 'system',
      operations: sorted,
      running,
      errors,
      latestAt,
      ...(progressValues.length > 0
        ? { progress: Math.round(progressValues.reduce((sum, value) => sum + value, 0) / progressValues.length) }
        : {}),
    })
  }
  groups.sort((a, b) => {
    if (a.running > 0 !== b.running > 0) return a.running > 0 ? -1 : 1
    if (a.errors > 0 !== b.errors > 0) return a.errors > 0 ? -1 : 1
    return b.latestAt - a.latestAt
  })
  return groups
}

export function countOperationStatus(operations: OperationRecord[]): { running: number; errors: number } {
  let running = 0
  let errors = 0
  for (const operation of operations) {
    if (operation.status === 'running' || operation.status === 'queued') running++
    if (isOperationError(operation)) errors++
  }
  return { running, errors }
}

/* ---------------- 持久化清洗 ---------------- */

export function sanitizeOperationRecords(raw: unknown): OperationRecord[] {
  if (!Array.isArray(raw)) return []
  const operations: OperationRecord[] = []
  for (const value of raw) {
    const operation = sanitizeOperation(value)
    if (operation) operations.push(operation)
  }
  return operations.slice(0, MAX_OPERATIONS)
}

function sanitizeOperation(raw: unknown): OperationRecord | null {
  if (!isRecord(raw)) return null
  const id = asString(raw.id)
  const workspace = WORKSPACES.includes(raw.workspace as OperationWorkspace)
    ? (raw.workspace as OperationWorkspace)
    : null
  const kind = KINDS.includes(raw.kind as OperationKind) ? (raw.kind as OperationKind) : null
  const status = STATUSES.includes(raw.status as OperationStatus) ? (raw.status as OperationStatus) : null
  const startedAt = asNumber(raw.startedAt)
  if (!id || !workspace || !kind || !status || startedAt === undefined) return null

  const events = Array.isArray(raw.events)
    ? raw.events.map(sanitizeEvent).filter((event): event is OperationEvent => !!event).slice(-MAX_EVENTS_PER_OPERATION)
    : []
  const title = asString(raw.title) ?? '未命名操作'
  const operation: OperationRecord = {
    id,
    groupId: asString(raw.groupId) ?? id,
    groupTitle: asString(raw.groupTitle) ?? title,
    workspace,
    kind,
    title,
    status,
    startedAt,
    events,
  }
  const endedAt = asNumber(raw.endedAt)
  if (endedAt !== undefined) operation.endedAt = endedAt
  const durationMs = asNumber(raw.durationMs)
  if (durationMs !== undefined) operation.durationMs = durationMs
  const ttfbMs = asNumber(raw.ttfbMs)
  if (ttfbMs !== undefined) operation.ttfbMs = ttfbMs
  const attempt = asNumber(raw.attempt)
  if (attempt !== undefined) operation.attempt = attempt
  const model = asString(raw.model)
  if (model) operation.model = model
  if (isModelSource(raw.modelSource)) operation.modelSource = raw.modelSource
  const endpoint = asString(raw.endpoint)
  if (endpoint) operation.endpoint = truncateText(endpoint, 300)
  if (isTransport(raw.transport)) operation.transport = raw.transport
  if (typeof raw.streaming === 'boolean') operation.streaming = raw.streaming

  const request = sanitizeRequest(raw.request)
  if (request) operation.request = request
  const result = sanitizeResult(raw.result)
  if (result) operation.result = result
  const error = sanitizeError(raw.error)
  if (error) operation.error = error
  const progress = sanitizeProgress(raw.progress)
  if (progress) operation.progress = progress
  const links = sanitizeLinks(raw.links)
  if (links) operation.links = links
  return operation
}

function sanitizeEvent(raw: unknown): OperationEvent | null {
  if (!isRecord(raw)) return null
  const t = asNumber(raw.t)
  const message = asString(raw.message)
  if (t === undefined || !message) return null
  const level = LEVELS.includes(raw.level as OperationLevel) ? (raw.level as OperationLevel) : 'info'
  const event: OperationEvent = {
    id: asString(raw.id) ?? createOperationId('ev_'),
    t,
    level,
    phase: asString(raw.phase) ?? 'event',
    message: truncateText(message, MAX_OPERATION_ERROR),
  }
  const data = isRecord(raw.data) ? sanitizeEventData(raw.data) : undefined
  if (data) event.data = data
  const attempt = asNumber(raw.attempt)
  if (attempt !== undefined) event.attempt = attempt
  const progress = asNumber(raw.progress)
  if (progress !== undefined) event.progress = progress
  return event
}

function sanitizeRequest(raw: unknown): OperationRequestSummary | undefined {
  if (!isRecord(raw)) return undefined
  const request: OperationRequestSummary = {}
  const preview = asString(raw.preview)
  if (preview) request.preview = truncateText(preview)
  for (const key of ['chars', 'refCount', 'imageCount', 'maxTokens', 'temperature', 'messages'] as const) {
    const value = asNumber(raw[key])
    if (value !== undefined) request[key] = value
  }
  return Object.keys(request).length > 0 ? request : undefined
}

function sanitizeResult(raw: unknown): OperationResultSummary | undefined {
  if (!isRecord(raw)) return undefined
  const result: OperationResultSummary = {}
  const preview = asString(raw.preview)
  if (preview) result.preview = truncateText(preview)
  for (const key of ['contentChars', 'imageCount', 'width', 'height', 'bytes'] as const) {
    const value = asNumber(raw[key])
    if (value !== undefined) result[key] = value
  }
  const mime = asString(raw.mime)
  if (mime) result.mime = truncateText(mime, 80)
  const ttfbMs = asNumber(raw.ttfbMs)
  if (ttfbMs !== undefined) result.ttfbMs = ttfbMs
  const finishReason = asString(raw.finishReason)
  if (finishReason) result.finishReason = truncateText(finishReason, 80)
  const usage = sanitizeUsage(raw.usage)
  if (usage) result.usage = usage
  return Object.keys(result).length > 0 ? result : undefined
}

function sanitizeUsage(raw: unknown): UsageInfo | undefined {
  if (!isRecord(raw)) return undefined
  const input = asNumber(raw.input_tokens)
  const output = asNumber(raw.output_tokens)
  const total = asNumber(raw.total_tokens)
  if (input === undefined && output === undefined && total === undefined) return undefined
  return {
    input_tokens: input ?? 0,
    output_tokens: output ?? 0,
    total_tokens: total ?? (input ?? 0) + (output ?? 0),
  }
}

function sanitizeError(raw: unknown): OperationError | undefined {
  if (!isRecord(raw)) return undefined
  const message = asString(raw.message)
  if (!message) return undefined
  const error: OperationError = { message: truncateText(message, MAX_OPERATION_ERROR) }
  const httpStatus = asNumber(raw.httpStatus)
  if (httpStatus !== undefined) error.httpStatus = httpStatus
  const code = asString(raw.code)
  if (code) error.code = truncateText(code, 80)
  return error
}

function sanitizeProgress(raw: unknown): { value: number; phase: string } | undefined {
  if (!isRecord(raw)) return undefined
  const value = asNumber(raw.value)
  if (value === undefined) return undefined
  return { value: Math.min(100, Math.max(0, value)), phase: asString(raw.phase) ?? '进行中' }
}

function sanitizeLinks(raw: unknown): OperationLinks | undefined {
  if (!isRecord(raw)) return undefined
  const links: OperationLinks = {}
  for (const key of ['taskId', 'imageId', 'projectId', 'itemId', 'characterId', 'sceneId', 'sectionId', 'ipId'] as const) {
    const value = asString(raw[key])
    if (value) links[key] = value
  }
  return Object.keys(links).length > 0 ? links : undefined
}

function isModelSource(value: unknown): value is OperationModelSource {
  return value === 'main-settings' || value === 'manga-settings' || value === 'vision-settings' || value === 'fallback-text'
}

function isTransport(value: unknown): value is OperationTransport {
  return value === 'images' || value === 'edits' || value === 'chat' || value === 'models'
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function asString(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined
}

function asNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}
