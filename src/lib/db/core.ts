import { type DBSchema, type IDBPDatabase, openDB } from 'idb'
import type { CharacterCard, CharacterImageRecord } from '../characters/types'
import type {
  ComicImageRecord,
  GenerationRecord,
  JobRecord,
  LabSessionImageRecord,
  LabSessionRecord,
  ProjectDraftRecord,
  ProjectRecord,
  UsageDailyRecord,
} from './types'

/**
 * v1 只有 settings 键值表。
 * v2 加入角色卡与角色图片两张表。
 * v3 加入项目、项目草稿、项目图片、生成历史、任务和每日用量；旧单草稿在启动时迁移。
 * v4 加入创作台当前会话快照和会话图片。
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
  projects: {
    key: string
    value: ProjectRecord
    indexes: {
      'by-updated': number
      'by-archived': number
    }
  }
  projectDrafts: {
    key: string
    value: ProjectDraftRecord
  }
  comicImages: {
    key: string
    value: ComicImageRecord
    indexes: {
      'by-project': string
      'by-page': string
      'by-created': number
    }
  }
  generationHistory: {
    key: string
    value: GenerationRecord
    indexes: {
      'by-project': string
      'by-target': string
      'by-created': number
    }
  }
  jobs: {
    key: string
    value: JobRecord
    indexes: {
      'by-project': string
      'by-status': string
      'by-created': number
    }
  }
  usageDaily: {
    key: string
    value: UsageDailyRecord
  }
  labSessions: {
    key: string
    value: LabSessionRecord
  }
  labSessionImages: {
    key: string
    value: LabSessionImageRecord
  }
}

export const DB_NAME = 'workbench'
export const DB_VERSION = 4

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

        if (oldVersion < 3) {
          const projects = db.createObjectStore('projects', { keyPath: 'id' })
          projects.createIndex('by-updated', 'updatedAt')
          projects.createIndex('by-archived', 'archived')

          db.createObjectStore('projectDrafts', { keyPath: 'projectId' })

          const comicImages = db.createObjectStore('comicImages', { keyPath: 'id' })
          comicImages.createIndex('by-project', 'projectId')
          comicImages.createIndex('by-page', 'pageId')
          comicImages.createIndex('by-created', 'createdAt')

          const history = db.createObjectStore('generationHistory', { keyPath: 'id' })
          history.createIndex('by-project', 'projectId')
          history.createIndex('by-target', 'targetId')
          history.createIndex('by-created', 'createdAt')

          const jobs = db.createObjectStore('jobs', { keyPath: 'id' })
          jobs.createIndex('by-project', 'projectId')
          jobs.createIndex('by-status', 'status')
          jobs.createIndex('by-created', 'createdAt')

          db.createObjectStore('usageDaily', { keyPath: 'date' })
        }

        if (oldVersion < 4) {
          db.createObjectStore('labSessions', { keyPath: 'id' })
          db.createObjectStore('labSessionImages', { keyPath: 'sessionId' })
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
