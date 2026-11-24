import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import type { ComposerDraft, MangaProject, TaskRecord } from '../types'
import type { ImageRecord } from '../types'

export interface WorkbenchDB extends DBSchema {
  settings: { key: string; value: unknown }
  tasks: { key: string; value: TaskRecord; indexes: { 'by-created': number } }
  images: {
    key: string
    value: ImageRecord
    indexes: { 'by-task': string; 'by-created': number }
  }
  templates: { key: string; value: import('../types').CustomTemplate }
  mangaProjects: { key: string; value: MangaProject }
  /** 左栏草稿：键固定为 composer（单草稿） */
  drafts: { key: string; value: ComposerDraft }
}

export const DB_NAME = 'image-workbench'
export const DB_VERSION = 4

let dbPromise: Promise<IDBPDatabase<WorkbenchDB>> | null = null

/** 所有领域 Repository 共用的 IndexedDB 连接。 */
export function getDB(): Promise<IDBPDatabase<WorkbenchDB>> {
  if (!dbPromise) {
    dbPromise = openDB<WorkbenchDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('settings')) {
          db.createObjectStore('settings')
        }
        if (!db.objectStoreNames.contains('tasks')) {
          const tasks = db.createObjectStore('tasks', { keyPath: 'id' })
          tasks.createIndex('by-created', 'createdAt')
        }
        if (!db.objectStoreNames.contains('images')) {
          const images = db.createObjectStore('images', { keyPath: 'id' })
          images.createIndex('by-task', 'taskId')
          images.createIndex('by-created', 'createdAt')
        }
        if (!db.objectStoreNames.contains('templates')) {
          db.createObjectStore('templates', { keyPath: 'id' })
        }
        if (!db.objectStoreNames.contains('mangaProjects')) {
          db.createObjectStore('mangaProjects', { keyPath: 'id' })
        }
        if (!db.objectStoreNames.contains('drafts')) {
          db.createObjectStore('drafts')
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
        console.warn(
          `[IndexedDB] 升级到 v${blockedVersion} 被其他标签页阻塞（当前 v${currentVersion}），请关闭旧标签页`,
        )
      },
      terminated() {
        dbPromise = null
      },
    })
  }
  return dbPromise
}
