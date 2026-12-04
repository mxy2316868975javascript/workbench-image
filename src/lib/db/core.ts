import { type DBSchema, type IDBPDatabase, openDB } from 'idb'
import type { CharacterCard, CharacterImageRecord } from '../characters/types'
import type {
  ComicImageRecord,
  ContentAssetRecord,
  ContentImageRecord,
  ContentPostRecord,
  ContentTemplateRecord,
  ExportPackageRecord,
  GenerationRecord,
  JobRecord,
  LabSessionImageRecord,
  LabSessionRecord,
  ProjectDraftRecord,
  ProjectRecord,
  QARecord,
  UsageDailyRecord,
  WorkflowDefinitionRecord,
  WorkflowRunRecord,
} from './types'

/**
 * v1 只有 settings 键值表。
 * v2 加入角色卡与角色图片两张表。
 * v3 加入项目、项目草稿、项目图片、生成历史、任务和每日用量；旧单草稿在启动时迁移。
 * v4 加入创作台当前会话快照和会话图片。
 * v5 加入图文内容工作台：图文、内容图片、工作流定义与运行、模板、素材、导出包和 QA 记录。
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
  contentPosts: {
    key: string
    value: ContentPostRecord
    indexes: {
      'by-updated': number
      'by-status': string
      'by-workspace': string
    }
  }
  contentImages: {
    key: string
    value: ContentImageRecord
    indexes: {
      'by-post': string
      'by-page': string
      'by-created': number
    }
  }
  workflowDefinitions: {
    key: string
    value: WorkflowDefinitionRecord
    indexes: {
      'by-updated': number
    }
  }
  workflowRuns: {
    key: string
    value: WorkflowRunRecord
    indexes: {
      'by-post': string
      'by-workflow': string
      'by-updated': number
    }
  }
  contentTemplates: {
    key: string
    value: ContentTemplateRecord
    indexes: {
      'by-updated': number
    }
  }
  contentAssets: {
    key: string
    value: ContentAssetRecord
    indexes: {
      'by-type': string
      'by-updated': number
    }
  }
  exportPackages: {
    key: string
    value: ExportPackageRecord
    indexes: {
      'by-post': string
      'by-created': number
    }
  }
  qaRecords: {
    key: string
    value: QARecord
    indexes: {
      'by-post': string
      'by-updated': number
    }
  }
}

export const DB_NAME = 'workbench'
export const DB_VERSION = 5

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

        if (oldVersion < 5) {
          const contentPosts = db.createObjectStore('contentPosts', { keyPath: 'id' })
          contentPosts.createIndex('by-updated', 'updatedAt')
          contentPosts.createIndex('by-status', 'status')
          contentPosts.createIndex('by-workspace', 'workspaceId')

          const contentImages = db.createObjectStore('contentImages', { keyPath: 'id' })
          contentImages.createIndex('by-post', 'postId')
          contentImages.createIndex('by-page', 'pageId')
          contentImages.createIndex('by-created', 'createdAt')

          const workflowDefinitions = db.createObjectStore('workflowDefinitions', { keyPath: 'id' })
          workflowDefinitions.createIndex('by-updated', 'updatedAt')

          const workflowRuns = db.createObjectStore('workflowRuns', { keyPath: 'id' })
          workflowRuns.createIndex('by-post', 'postId')
          workflowRuns.createIndex('by-workflow', 'workflowId')
          workflowRuns.createIndex('by-updated', 'updatedAt')

          const contentTemplates = db.createObjectStore('contentTemplates', { keyPath: 'id' })
          contentTemplates.createIndex('by-updated', 'updatedAt')

          const contentAssets = db.createObjectStore('contentAssets', { keyPath: 'id' })
          contentAssets.createIndex('by-type', 'type')
          contentAssets.createIndex('by-updated', 'updatedAt')

          const exportPackages = db.createObjectStore('exportPackages', { keyPath: 'id' })
          exportPackages.createIndex('by-post', 'postId')
          exportPackages.createIndex('by-created', 'createdAt')

          const qaRecords = db.createObjectStore('qaRecords', { keyPath: 'id' })
          qaRecords.createIndex('by-post', 'postId')
          // QARecord 没有 updatedAt；等待审核的记录 checkedAt 为 null，不进入该索引。
          qaRecords.createIndex('by-updated', 'checkedAt')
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
