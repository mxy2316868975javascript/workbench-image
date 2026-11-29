import { type DBSchema, type IDBPDatabase, openDB } from 'idb'

/**
 * 当前只有 settings 一个 object store，键值对存放（无 keyPath）。
 * 后续加业务表时在这里提升版本并补 upgrade 分支。
 */
export interface WorkbenchDB extends DBSchema {
  settings: {
    key: string
    value: unknown
  }
}

export const DB_NAME = 'workbench'
export const DB_VERSION = 1

let dbPromise: Promise<IDBPDatabase<WorkbenchDB>> | null = null

export function getDB(): Promise<IDBPDatabase<WorkbenchDB>> {
  if (!dbPromise) {
    dbPromise = openDB<WorkbenchDB>(DB_NAME, DB_VERSION, {
      upgrade(db, oldVersion) {
        if (oldVersion < 1) {
          db.createObjectStore('settings')
        }
      },
      blocking(_currentVersion, blockedVersion, event) {
        try {
          ;(event.target as IDBDatabase | null)?.close()
        } catch {
          /* 忽略关闭异常 */
        }
        dbPromise = null
        console.warn(`[IndexedDB] 其他标签页请求升级到 v${blockedVersion}，已关闭当前连接`)
      },
      blocked(currentVersion, blockedVersion) {
        console.warn(`[IndexedDB] 升级到 v${blockedVersion} 被其他标签页阻塞（当前 v${currentVersion}）`)
      },
      terminated() {
        dbPromise = null
      },
    })
  }
  return dbPromise
}
