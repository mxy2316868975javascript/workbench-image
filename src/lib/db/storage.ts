/**
 * 浏览器本机存储状态：持久化授权、配额估算和写入错误判定。
 * 只读浏览器能力，不碰 IndexedDB；不支持时返回明确的降级值。
 */

export type PersistenceStatus = 'granted' | 'denied' | 'unsupported'

export interface StorageEstimate {
  usage: number
  quota: number
}

function hasStorageApi(): boolean {
  return typeof navigator !== 'undefined' && Boolean(navigator.storage)
}

/** 读取当前源是否已获得持久化存储授权。 */
export async function readPersistenceStatus(): Promise<PersistenceStatus> {
  if (!hasStorageApi() || typeof navigator.storage.persisted !== 'function') return 'unsupported'
  try {
    return (await navigator.storage.persisted()) ? 'granted' : 'denied'
  } catch {
    return 'denied'
  }
}

/** 请求持久化存储，避免空间紧张时浏览器清理 IndexedDB；需要用户手势时由调用方触发。 */
export async function requestPersistentStorage(): Promise<PersistenceStatus> {
  if (!hasStorageApi() || typeof navigator.storage.persist !== 'function') return 'unsupported'
  try {
    if (typeof navigator.storage.persisted === 'function' && (await navigator.storage.persisted())) {
      return 'granted'
    }
    return (await navigator.storage.persist()) ? 'granted' : 'denied'
  } catch {
    return 'denied'
  }
}

/** 读取整个源的已用/配额字节数。 */
export async function readStorageEstimate(): Promise<StorageEstimate | null> {
  if (!hasStorageApi() || typeof navigator.storage.estimate !== 'function') return null
  try {
    const { usage, quota } = await navigator.storage.estimate()
    if (typeof usage !== 'number' || typeof quota !== 'number' || quota <= 0) return null
    return { usage, quota }
  } catch {
    return null
  }
}

/** IndexedDB 写入失败时区分“空间不足”和普通写入错误。 */
export function isQuotaExceeded(error: unknown): boolean {
  if (typeof DOMException !== 'undefined' && error instanceof DOMException) {
    return error.name === 'QuotaExceededError' || error.name === 'NS_ERROR_DOM_QUOTA_REACHED' || error.code === 22
  }
  if (error instanceof Error) {
    return /quota|storage.*full|空间不足|存储空间/i.test(`${error.name} ${error.message}`)
  }
  return false
}

/** 人类可读的字节数，用于存档面板和错误提示。 */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let value = bytes
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit += 1
  }
  const digits = value >= 100 ? 0 : value >= 10 ? 1 : 2
  return `${value.toFixed(digits)} ${units[unit]}`
}
