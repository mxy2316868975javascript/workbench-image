import { deleteKV, getKV, setKV } from './kv'
import { sanitizeOperationRecords, type OperationRecord } from '../operation-log'

const OPERATION_LOG_KEY = 'operation-log.v1'
const OPERATION_LOG_VERSION = 1

export interface PersistedOperationLog {
  version: number
  savedAt: number
  operations: OperationRecord[]
}

/** 读取上次会话的操作日志；损坏或旧版本直接丢弃，避免阻塞启动。 */
export async function loadOperationLog(): Promise<PersistedOperationLog | undefined> {
  const raw = await getKV<unknown>(OPERATION_LOG_KEY)
  if (!isRecord(raw)) return undefined
  const version = typeof raw.version === 'number' ? raw.version : 0
  if (version !== OPERATION_LOG_VERSION) return undefined
  const savedAt = typeof raw.savedAt === 'number' ? raw.savedAt : 0
  const operations = sanitizeOperationRecords(raw.operations)
  return { version: OPERATION_LOG_VERSION, savedAt, operations }
}

export async function saveOperationLog(operations: OperationRecord[]): Promise<void> {
  const payload: PersistedOperationLog = {
    version: OPERATION_LOG_VERSION,
    savedAt: Date.now(),
    operations,
  }
  await setKV(OPERATION_LOG_KEY, payload)
}

export async function deleteOperationLog(): Promise<void> {
  await deleteKV(OPERATION_LOG_KEY)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
