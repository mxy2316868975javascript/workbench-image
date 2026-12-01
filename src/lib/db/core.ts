import { type DBSchema, type IDBPDatabase, openDB } from 'idb'
import type { CharacterCard, CharacterImageRecord } from '../characters/types'

/**
 * v1 只有 settings 键值表。
 * v2 加入角色卡与角色图片两张表；后续加业务表继续提升版本并补 upgrade 分支。
 */
export interface WorkbenchDB extends DBSchema {
  settings: {
    key: string
    value: unknown
  }
  characters: {
    key: string
    value: CharacterCard
    indexes: {
      'by-updated': number
      'by-name': string
      'by-archived': number
    }
  }
  characterImages: {
    key: string
    value: CharacterImageRecord
    indexes: {
      'by-character': string
    }
  }
}

export const DB_NAME = 'workbench'
export const DB_VERSION = 2

let dbPromise: Promise<IDBPDatabase<WorkbenchDB>> | null = null

export function getDB(): Promise<IDBPDatabase<WorkbenchDB>> {
  if (!dbPromise) {
    dbPromise = openDB<WorkbenchDB>(DB_NAME, DB_VERSION, {
      upgrade(db, oldVersion) {
        if (oldVersion < 1) {
          db.createObjectStore('settings')
        }

        if (oldVersion < 2) {
          const characters = db.createObjectStore('characters', { keyPath: 'id' })
          characters.createIndex('by-updated', 'updatedAt')
          characters.createIndex('by-name', 'nameLower')
          characters.createIndex('by-archived', 'archived')

          const images = db.createObjectStore('characterImages', { keyPath: 'id' })
          images.createIndex('by-character', 'characterId')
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
    }).catch((error) => {
      dbPromise = null
      throw error
    })
  }
  return dbPromise
}
