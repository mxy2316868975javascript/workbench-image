import { type DBSchema, type IDBPDatabase, type IDBPTransaction, openDB } from 'idb'
import type { CharacterCard, CharacterImageRecord } from '../characters/types'
import { AppError, messageOf } from '../errors.ts'
import type {
  ComicImageRecord,
  ContentAssetRecord,
  ContentImageRecord,
  ContentPostRecord,
  ContentTemplateRecord,
  DrawGenerationRecord,
  DrawImageRecord,
  ExportPackageRecord,
  GenerationRecord,
  JobRecord,
  LabSessionImageRecord,
  LabSessionRecord,
  PerlerProjectRecord,
  PerlerSourceRecord,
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
 * v6 起每次升级都幂等补齐对象表和索引；打开连接后自检 schema，版本号已到但缺表/索引时自动升一版修复。
 * v7 加入拼豆作品与拼豆原图两张表。
 * v8 加入独立生图的生成记录与图片表。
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
  perlerProjects: {
    key: string
    value: PerlerProjectRecord
    indexes: {
      'by-updated': number
    }
  }
  perlerSources: {
    key: string
    value: PerlerSourceRecord
  }
  drawGenerations: {
    key: string
    value: DrawGenerationRecord
    indexes: {
      'by-created': number
    }
  }
  drawImages: {
    key: string
    value: DrawImageRecord
    indexes: {
      'by-generation': string
    }
  }
}

export const DB_NAME = 'workbench'
export const DB_VERSION = 8

type WorkbenchStoreName =
  | 'settings'
  | 'characters'
  | 'characterImages'
  | 'projects'
  | 'projectDrafts'
  | 'comicImages'
  | 'generationHistory'
  | 'jobs'
  | 'usageDaily'
  | 'labSessions'
  | 'labSessionImages'
  | 'contentPosts'
  | 'contentImages'
  | 'workflowDefinitions'
  | 'workflowRuns'
  | 'contentTemplates'
  | 'contentAssets'
  | 'exportPackages'
  | 'qaRecords'
  | 'perlerProjects'
  | 'perlerSources'
  | 'drawGenerations'
  | 'drawImages'

interface StoreSpec {
  name: WorkbenchStoreName
  options?: IDBObjectStoreParameters
  indexes?: Array<readonly [string, string | string[]]>
}

/** v6 修复清单：历史库可能已在 v5 但表或索引不完整，按当前 schema 全量补齐。 */
const STORE_SPECS: StoreSpec[] = [
  { name: 'settings' },
  {
    name: 'characters',
    options: { keyPath: 'id' },
    indexes: [
      ['by-updated', 'updatedAt'],
      ['by-name', 'nameLower'],
      ['by-archived', 'archived'],
    ],
  },
  {
    name: 'characterImages',
    options: { keyPath: 'id' },
    indexes: [['by-character', 'characterId']],
  },
  {
    name: 'projects',
    options: { keyPath: 'id' },
    indexes: [
      ['by-updated', 'updatedAt'],
      ['by-archived', 'archived'],
    ],
  },
  { name: 'projectDrafts', options: { keyPath: 'projectId' } },
  {
    name: 'comicImages',
    options: { keyPath: 'id' },
    indexes: [
      ['by-project', 'projectId'],
      ['by-page', 'pageId'],
      ['by-created', 'createdAt'],
    ],
  },
  {
    name: 'generationHistory',
    options: { keyPath: 'id' },
    indexes: [
      ['by-project', 'projectId'],
      ['by-target', 'targetId'],
      ['by-created', 'createdAt'],
    ],
  },
  {
    name: 'jobs',
    options: { keyPath: 'id' },
    indexes: [
      ['by-project', 'projectId'],
      ['by-status', 'status'],
      ['by-created', 'createdAt'],
    ],
  },
  { name: 'usageDaily', options: { keyPath: 'date' } },
  { name: 'labSessions', options: { keyPath: 'id' } },
  { name: 'labSessionImages', options: { keyPath: 'sessionId' } },
  {
    name: 'contentPosts',
    options: { keyPath: 'id' },
    indexes: [
      ['by-updated', 'updatedAt'],
      ['by-status', 'status'],
      ['by-workspace', 'workspaceId'],
    ],
  },
  {
    name: 'contentImages',
    options: { keyPath: 'id' },
    indexes: [
      ['by-post', 'postId'],
      ['by-page', 'pageId'],
      ['by-created', 'createdAt'],
    ],
  },
  {
    name: 'workflowDefinitions',
    options: { keyPath: 'id' },
    indexes: [['by-updated', 'updatedAt']],
  },
  {
    name: 'workflowRuns',
    options: { keyPath: 'id' },
    indexes: [
      ['by-post', 'postId'],
      ['by-workflow', 'workflowId'],
      ['by-updated', 'updatedAt'],
    ],
  },
  {
    name: 'contentTemplates',
    options: { keyPath: 'id' },
    indexes: [['by-updated', 'updatedAt']],
  },
  {
    name: 'contentAssets',
    options: { keyPath: 'id' },
    indexes: [
      ['by-type', 'type'],
      ['by-updated', 'updatedAt'],
    ],
  },
  {
    name: 'exportPackages',
    options: { keyPath: 'id' },
    indexes: [
      ['by-post', 'postId'],
      ['by-created', 'createdAt'],
    ],
  },
  {
    name: 'qaRecords',
    options: { keyPath: 'id' },
    indexes: [
      ['by-post', 'postId'],
      ['by-updated', 'checkedAt'],
    ],
  },
  {
    name: 'perlerProjects',
    options: { keyPath: 'id' },
    indexes: [['by-updated', 'updatedAt']],
  },
  { name: 'perlerSources', options: { keyPath: 'projectId' } },
  {
    name: 'drawGenerations',
    options: { keyPath: 'id' },
    indexes: [['by-created', 'createdAt']],
  },
  {
    name: 'drawImages',
    options: { keyPath: 'id' },
    indexes: [['by-generation', 'generationId']],
  },
]

let dbPromise: Promise<IDBPDatabase<WorkbenchDB>> | null = null

type VersionChangeStore = {
  indexNames: DOMStringList
  createIndex: (name: string, keyPath: string | string[]) => unknown
}

/**
 * 按 STORE_SPECS 幂等补齐表和索引。
 * 每次升级都执行：历史库可能版本号已到当前值，但旧构建漏建了表或索引。
 */
function ensureSchema(
  db: IDBPDatabase<WorkbenchDB>,
  tx: IDBPTransaction<WorkbenchDB, ArrayLike<WorkbenchStoreName>, 'versionchange'>,
): void {
  for (const spec of STORE_SPECS) {
    const store = (db.objectStoreNames.contains(spec.name)
      ? tx.objectStore(spec.name)
      : db.createObjectStore(spec.name, spec.options)) as unknown as VersionChangeStore
    for (const [indexName, keyPath] of spec.indexes ?? []) {
      if (!store.indexNames.contains(indexName)) store.createIndex(indexName, keyPath)
    }
  }
}

/** 列出连接上缺失的对象表/索引，空数组表示 schema 与当前代码一致。导出给测试用。 */
export function listSchemaGaps(db: Pick<IDBPDatabase<WorkbenchDB>, 'objectStoreNames' | 'transaction'>): string[] {
  const present = STORE_SPECS.filter((spec) => db.objectStoreNames.contains(spec.name)).map((spec) => spec.name)
  if (present.length === 0) return STORE_SPECS.map((spec) => spec.name)
  const tx = db.transaction(present, 'readonly')
  const gaps: string[] = []
  for (const spec of STORE_SPECS) {
    if (!db.objectStoreNames.contains(spec.name)) {
      gaps.push(spec.name)
      continue
    }
    const store = tx.objectStore(spec.name) as unknown as VersionChangeStore
    for (const [indexName] of spec.indexes ?? []) {
      if (!store.indexNames.contains(indexName)) gaps.push(`${spec.name}.${indexName}`)
    }
  }
  return gaps
}

function upgradeDatabase(
  db: IDBPDatabase<WorkbenchDB>,
  _oldVersion: number,
  _newVersion: number | null,
  tx: IDBPTransaction<WorkbenchDB, ArrayLike<WorkbenchStoreName>, 'versionchange'>,
): void {
  // 所有升级都走幂等补齐：旧库可能缺表、缺索引，也可能是同源其他应用占用了同名库。
  // 不再按版本号逐个 createObjectStore，避免表已存在时抛 ConstraintError 中断升级。
  ensureSchema(db, tx)
}

function isVersionError(error: unknown): boolean {
  return error instanceof Error && error.name === 'VersionError'
}

function toStorageError(error: unknown): AppError {
  if (error instanceof AppError) return error
  if (isVersionError(error)) {
    return new AppError({
      kind: 'storage',
      message: '本机数据库版本高于当前应用，自动修复未完成。请关闭其他标签页后刷新页面重试。',
      detail: messageOf(error),
      cause: error,
    })
  }
  return new AppError({
    kind: 'storage',
    message: `本机数据库初始化失败：${messageOf(error)}。请刷新页面重试。`,
    detail: messageOf(error),
    cause: error,
  })
}

function openDatabase(version?: number): Promise<IDBPDatabase<WorkbenchDB>> {
  return openDB<WorkbenchDB>(DB_NAME, version, {
    upgrade: upgradeDatabase,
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

/**
 * 打开数据库并自检 schema：
 * 1. 本机库版本更高时，直接打开并在 schema 完整时沿用，不再无谓升版；
 * 2. 缺表/索引时升一版触发 ensureSchema 修复，修好后下次启动版本保持稳定。
 */
async function openWithRepair(): Promise<IDBPDatabase<WorkbenchDB>> {
  try {
    let db: IDBPDatabase<WorkbenchDB>
    try {
      db = await openDatabase(DB_VERSION)
    } catch (error) {
      if (!isVersionError(error)) throw error
      // 本机库版本高于代码版本：改为按实际版本打开，再判断 schema 是否完整。
      console.warn('[IndexedDB] 本机库版本高于代码版本，按实际版本打开并检查 schema')
      db = await openDatabase()
    }
    const gaps = listSchemaGaps(db)
    if (gaps.length === 0) return db
    // 版本号已到但表或索引缺失：关闭连接，提一版让 upgrade 补齐。
    const next = db.version + 1
    console.warn(`[IndexedDB] 检测到缺失的表/索引（${gaps.join('、')}），升级到 v${next} 修复`)
    db.close()
    return await openDatabase(next)
  } catch (error) {
    throw toStorageError(error)
  }
}

export function getDB(): Promise<IDBPDatabase<WorkbenchDB>> {
  if (!dbPromise) {
    dbPromise = openWithRepair().catch((error) => {
      dbPromise = null
      throw error
    })
  }
  return dbPromise
}
