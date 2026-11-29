/**
 * 全局操作日志 Store：只被日志面板订阅，不写入主 store。
 * 负责 operation 生命周期、筛选焦点、容量控制与 IndexedDB 快照持久化。
 */
import { useSyncExternalStore } from 'react'
import {
  configureOperationSink,
  createOperationId,
  groupOperations,
  MAX_EVENTS_PER_OPERATION,
  MAX_OPERATION_EVENTS,
  MAX_OPERATIONS,
  normalizeOperationError,
  OPERATION_RETENTION_MS,
  sanitizeEventData,
  startOperation as startWithSink,
  type OperationEvent,
  type OperationFocus,
  type OperationLevel,
  type OperationRecord,
  type OperationResultPatch,
  type OperationStartInput,
  type OperationTracer,
} from '../lib/operation-log'
import { deleteOperationLog, loadOperationLog, saveOperationLog } from '../lib/db/operation-log'
import { useExternalStoreSelector } from './selector'

export interface OperationLogState {
  loaded: boolean
  operations: Record<string, OperationRecord>
  /** 新操作在前 */
  order: string[]
  revision: number
  focus: OperationFocus | null
  persistError?: string
}

const PERSIST_DEBOUNCE_MS = 800
const PROGRESS_STATE_MS = 300
const PROGRESS_PERSIST_MS = 5000

export class OperationLogStore {
  private state: OperationLogState = {
    loaded: false,
    operations: {},
    order: [],
    revision: 0,
    focus: null,
  }

  private listeners = new Set<() => void>()
  private initPromise: Promise<void> | null = null
  private persistEnabled = false
  private persistTimer: ReturnType<typeof setTimeout> | null = null
  private lastProgressAt = new Map<string, number>()
  private lastProgressPersistAt = new Map<string, number>()
  private pagehideBound = false

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  getState = () => this.state

  private set(patch: Partial<OperationLogState>) {
    this.state = { ...this.state, ...patch }
    this.listeners.forEach((listener) => listener())
  }

  private touch() {
    this.set({ revision: this.state.revision + 1 })
  }

  /* ---------------- 初始化与持久化 ---------------- */

  init(options: { persist: boolean } = { persist: true }): Promise<void> {
    this.persistEnabled = options.persist
    this.initPromise ??= this.doInit(options.persist)
    return this.initPromise
  }

  private async doInit(persist: boolean): Promise<void> {
    let loaded: OperationRecord[] = []
    if (persist) {
      try {
        const payload = await loadOperationLog()
        loaded = payload?.operations ?? []
      } catch (err) {
        console.warn('[operation-log] 读取失败', err)
      }
    }
    const existingIds = new Set(Object.keys(this.state.operations))
    const candidates = loaded.filter((operation) => !existingIds.has(operation.id))
    const merged = [...candidates.map((operation) => this.markLoadedOperation(operation)), ...Object.values(this.state.operations)]
    merged.sort((a, b) => b.startedAt - a.startedAt)
    const operations: Record<string, OperationRecord> = {}
    for (const operation of merged) operations[operation.id] = operation
    this.set({
      loaded: true,
      operations,
      order: merged.map((operation) => operation.id),
    })
    this.trim()
    this.touch()
    // init 完成前可能已经产生了内存操作，补一次落库
    if (Object.keys(this.state.operations).length > 0) this.schedulePersist()
    this.bindFlushListeners()
  }

  private markLoadedOperation(operation: OperationRecord): OperationRecord {
    if (operation.status !== 'running' && operation.status !== 'queued') return operation
    const now = Date.now()
    const event: OperationEvent = {
      id: createOperationId('ev_'),
      t: now,
      level: 'warn',
      phase: 'interrupted',
      message: '页面刷新或关闭，操作状态未知',
    }
    return {
      ...operation,
      status: 'interrupted',
      endedAt: now,
      durationMs: now - operation.startedAt,
      events: [...operation.events, event].slice(-MAX_EVENTS_PER_OPERATION),
    }
  }

  private bindFlushListeners() {
    if (this.pagehideBound || typeof window === 'undefined') return
    this.pagehideBound = true
    window.addEventListener('pagehide', () => void this.flush())
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') void this.flush()
    })
  }

  private schedulePersist() {
    if (!this.persistEnabled || !this.state.loaded) return
    if (this.persistTimer) clearTimeout(this.persistTimer)
    this.persistTimer = setTimeout(() => {
      this.persistTimer = null
      void this.persist()
    }, PERSIST_DEBOUNCE_MS)
  }

  async flush(): Promise<void> {
    if (this.persistTimer) {
      clearTimeout(this.persistTimer)
      this.persistTimer = null
    }
    await this.persist()
  }

  private async persist(): Promise<void> {
    if (!this.persistEnabled || !this.state.loaded) return
    this.trim()
    const operations = this.state.order
      .map((id) => this.state.operations[id])
      .filter((operation): operation is OperationRecord => !!operation)
    try {
      await saveOperationLog(operations)
      if (this.state.persistError) this.set({ persistError: undefined })
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      this.set({ persistError: `操作日志保存失败：${message}` })
    }
  }

  /* ---------------- 生命周期 ---------------- */

  start(input: OperationStartInput): OperationTracer {
    const now = Date.now()
    const id = createOperationId('op_')
    const operation: OperationRecord = {
      ...input,
      id,
      status: 'running',
      startedAt: now,
      events: [
        {
          id: createOperationId('ev_'),
          t: now,
          level: 'debug',
          phase: 'start',
          message: '操作已创建',
        },
      ],
    }
    this.set({
      operations: { ...this.state.operations, [id]: operation },
      order: [id, ...this.state.order],
    })
    this.touch()
    this.schedulePersist()

    return {
      id,
      event: (level, phase, message, data) => this.appendEvent(id, level, phase, message, data),
      progress: (value, phase) => this.setProgress(id, value, phase),
      attempt: (value, data) => this.setAttempt(id, value, data),
      result: (patch) => this.mergeResult(id, patch),
      finish: (patch) => this.finish(id, patch),
      fail: (error, extra) => this.fail(id, error, extra),
      cancel: (message) => this.cancel(id, message),
    }
  }

  private appendEvent(
    id: string,
    level: OperationLevel,
    phase: string,
    message: string,
    data?: Record<string, unknown>,
  ) {
    const operation = this.state.operations[id]
    if (!operation) return
    const sanitized = sanitizeEventData(data)
    const event: OperationEvent = {
      id: createOperationId('ev_'),
      t: Date.now(),
      level,
      phase,
      message,
      ...(sanitized ? { data: sanitized } : {}),
      ...(operation.attempt !== undefined ? { attempt: operation.attempt } : {}),
    }
    const events = [...operation.events, event].slice(-MAX_EVENTS_PER_OPERATION)
    this.replaceOperation(id, { ...operation, events })
    this.schedulePersist()
  }

  private setProgress(id: string, value: number, phase?: string) {
    const operation = this.state.operations[id]
    if (!operation) return
    const nextValue = Math.min(100, Math.max(0, Math.round(value)))
    const nextPhase = phase ?? operation.progress?.phase ?? '进行中'
    const now = Date.now()
    const last = this.lastProgressAt.get(id) ?? 0
    if (now - last < PROGRESS_STATE_MS && operation.progress?.phase === nextPhase) return
    this.lastProgressAt.set(id, now)

    this.replaceOperation(id, {
      ...operation,
      progress: { value: nextValue, phase: nextPhase },
    })
    // 进度本身不写事件，避免 60 条事件上限被进度刷满；只做低频落库
    const lastPersist = this.lastProgressPersistAt.get(id) ?? 0
    if (now - lastPersist >= PROGRESS_PERSIST_MS) {
      this.lastProgressPersistAt.set(id, now)
      this.schedulePersist()
    }
  }

  private setAttempt(id: string, value: number, data?: Record<string, unknown>) {
    const operation = this.state.operations[id]
    if (!operation) return
    this.replaceOperation(id, { ...operation, attempt: value })
    this.appendEvent(id, 'info', 'attempt', `第 ${value} 次尝试`, data)
  }

  private mergeResult(id: string, patch: OperationResultPatch) {
    const operation = this.state.operations[id]
    if (!operation) return
    this.replaceOperation(id, {
      ...operation,
      ...(patch.ttfbMs !== undefined ? { ttfbMs: patch.ttfbMs } : {}),
      result: { ...operation.result, ...patch },
    })
    this.schedulePersist()
  }

  private finish(id: string, patch?: OperationResultPatch) {
    const operation = this.state.operations[id]
    if (!operation || isTerminal(operation.status)) return
    const now = Date.now()
    const progress =
      operation.progress || operation.kind.startsWith('image')
        ? { value: 100, phase: '完成' }
        : operation.progress
    const event: OperationEvent = {
      id: createOperationId('ev_'),
      t: now,
      level: 'success',
      phase: 'finish',
      message: '操作完成',
      ...(operation.attempt !== undefined ? { attempt: operation.attempt } : {}),
    }
    this.replaceOperation(id, {
      ...operation,
      status: 'success',
      endedAt: now,
      durationMs: now - operation.startedAt,
      result: { ...operation.result, ...patch },
      ...(progress ? { progress } : {}),
      events: [...operation.events, event].slice(-MAX_EVENTS_PER_OPERATION),
    })
    this.lastProgressAt.delete(id)
    this.lastProgressPersistAt.delete(id)
    this.schedulePersist()
  }

  private fail(id: string, error: unknown, extra?: { httpStatus?: number; code?: string }) {
    const operation = this.state.operations[id]
    if (!operation || isTerminal(operation.status)) return
    const now = Date.now()
    const normalized = normalizeOperationError(error, extra)
    const event: OperationEvent = {
      id: createOperationId('ev_'),
      t: now,
      level: 'error',
      phase: 'error',
      message: normalized.message,
      ...(normalized.httpStatus || normalized.code
        ? {
            data: {
              ...(normalized.httpStatus ? { httpStatus: normalized.httpStatus } : {}),
              ...(normalized.code ? { code: normalized.code } : {}),
            },
          }
        : {}),
      ...(operation.attempt !== undefined ? { attempt: operation.attempt } : {}),
    }
    this.replaceOperation(id, {
      ...operation,
      status: 'error',
      endedAt: now,
      durationMs: now - operation.startedAt,
      error: normalized,
      events: [...operation.events, event].slice(-MAX_EVENTS_PER_OPERATION),
    })
    this.lastProgressAt.delete(id)
    this.lastProgressPersistAt.delete(id)
    this.schedulePersist()
  }

  private cancel(id: string, message = '操作已取消') {
    const operation = this.state.operations[id]
    if (!operation || isTerminal(operation.status)) return
    const now = Date.now()
    const event: OperationEvent = {
      id: createOperationId('ev_'),
      t: now,
      level: 'warn',
      phase: 'cancel',
      message,
      ...(operation.attempt !== undefined ? { attempt: operation.attempt } : {}),
    }
    this.replaceOperation(id, {
      ...operation,
      status: 'cancelled',
      endedAt: now,
      durationMs: now - operation.startedAt,
      events: [...operation.events, event].slice(-MAX_EVENTS_PER_OPERATION),
    })
    this.lastProgressAt.delete(id)
    this.lastProgressPersistAt.delete(id)
    this.schedulePersist()
  }

  private replaceOperation(id: string, operation: OperationRecord) {
    this.set({ operations: { ...this.state.operations, [id]: operation } })
    this.touch()
  }

  /* ---------------- 查询 / 清理 ---------------- */

  setFocus(focus: OperationFocus | null) {
    this.set({ focus })
    this.touch()
  }

  clearFocus() {
    this.set({ focus: null })
    this.touch()
  }

  async clear(): Promise<void> {
    if (this.persistTimer) {
      clearTimeout(this.persistTimer)
      this.persistTimer = null
    }
    this.lastProgressAt.clear()
    this.lastProgressPersistAt.clear()
    try {
      if (this.persistEnabled) await deleteOperationLog()
    } catch {
      /* 删除失败时仍清空内存，避免阻塞主数据清理 */
    } finally {
      this.set({
        operations: {},
        order: [],
        focus: null,
        persistError: undefined,
      })
      this.touch()
    }
  }

  exportJson(): string {
    const operations = this.state.order
      .map((id) => this.state.operations[id])
      .filter((operation): operation is OperationRecord => !!operation)
    return JSON.stringify(
      {
        version: 1,
        exportedAt: Date.now(),
        operations,
      },
      null,
      2,
    )
  }

  /** 组视图纯函数入口，组件与测试共用。 */
  grouped() {
    const operations = this.state.order
      .map((id) => this.state.operations[id])
      .filter((operation): operation is OperationRecord => !!operation)
    return groupOperations(operations)
  }

  private trim() {
    const now = Date.now()
    const operations: Record<string, OperationRecord> = {}
    const order: string[] = []
    let kept = 0
    for (const id of this.state.order) {
      const operation = this.state.operations[id]
      if (!operation) continue
      const active = operation.status === 'running' || operation.status === 'queued'
      const expired = !active && operation.endedAt !== undefined && now - operation.endedAt > OPERATION_RETENTION_MS
      if (expired) continue
      if (!active && kept >= MAX_OPERATIONS) continue
      operations[id] = operation
      order.push(id)
      if (!active) kept++
    }

    let totalEvents = 0
    for (const id of order) totalEvents += operations[id]?.events.length ?? 0
    if (totalEvents > MAX_OPERATION_EVENTS) {
      for (const id of [...order].reverse()) {
        if (totalEvents <= MAX_OPERATION_EVENTS) break
        const operation = operations[id]
        if (!operation) continue
        const excess = totalEvents - MAX_OPERATION_EVENTS
        const drop = Math.min(excess, operation.events.length)
        if (drop > 0) {
          operations[id] = { ...operation, events: operation.events.slice(drop) }
          totalEvents -= drop
        }
      }
    }

    this.state = { ...this.state, operations, order }
    this.listeners.forEach((listener) => listener())
  }
}

function isTerminal(status: OperationRecord['status']): boolean {
  return status === 'success' || status === 'error' || status === 'cancelled' || status === 'interrupted'
}

export const operationLog = new OperationLogStore()
configureOperationSink({ start: (input) => operationLog.start(input) })

/** 供测试替换 sink；业务代码不要调用。 */
export function startOperation(input: OperationStartInput): OperationTracer {
  return startWithSink(input)
}

export function useOperationLog(): OperationLogState {
  return useSyncExternalStore(operationLog.subscribe, operationLog.getState, operationLog.getState)
}

export function useOperationLogSelector<Selected>(
  selector: (state: OperationLogState) => Selected,
  equality?: (previous: Selected, next: Selected) => boolean,
): Selected {
  return useExternalStoreSelector(operationLog, selector, equality)
}
