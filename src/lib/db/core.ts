import { type DBSchema, type IDBPDatabase, type IDBPTransaction, openDB } from 'idb'
import type { CharacterCard, CharacterImageRecord } from '../characters/types'
import { AppError, messageOf } from '../errors.ts'
import type {
  LinkImageRecord,
  LinkProjectRecord,
  NailImageRecord,
  NailProjectRecord,
  NailRecipeHistoryRecord,
  RedrawProjectRecord,
  UsageDailyRecord,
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
 * v9 加入链接拆解记录表。
 * v10 移除图文、拼豆和独立生图模块，删除它们遗留的对象表。
 * v11 加入链接拆解重新生成图。
 * v12 移除漫画与创作模块，删除项目、草稿、项目图片、任务和创作会话表。
 * v13 移除只写不读的生成历史表，并删除无人查询的旧索引。
 * v14 加入内容增长工作流项目与图片两张表。
 * v15 下线内容增长模块，删除它们遗留的两张表。
 * v16 加入美甲垂直工作台项目与图片两张表。
 * v17 加入美甲款式历史账本表，防止跨批次重复款式。
 * v18 加入双格重绘历史记录表。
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
    }
  }
  characterImages: {
    key: string
    value: CharacterImageRecord
    indexes: {
      'by-character': string
    }
  }
  usageDaily: {
    key: string
    value: UsageDailyRecord
  }
  linkProjects: {
    key: string
    value: LinkProjectRecord
    indexes: {
      'by-updated': number
    }
  }
  linkImages: {
    key: string
    value: LinkImageRecord
    indexes: {
      'by-draft': string
    }
  }
  nailProjects: {
    key: string
    value: NailProjectRecord
    indexes: {
      'by-updated': number
    }
  }
  nailImages: {
    key: string
    value: NailImageRecord
    indexes: {
      'by-project': string
    }
  }
  nailRecipeHistory: {
    key: string
    value: NailRecipeHistoryRecord
  }
  redrawProjects: {
    key: string
    value: RedrawProjectRecord
    indexes: {
      'by-updated': number
    }
  }
}

export const DB_NAME = 'workbench'
export const DB_VERSION = 18

/** 已下线模块遗留的对象表；升级时物理删除，顺带释放其中图片占用的空间。 */
const REMOVED_STORES = [
  'contentPosts',
  'contentImages',
  'workflowDefinitions',
  'workflowRuns',
  'contentTemplates',
  'contentAssets',
  'exportPackages',
  'qaRecords',
  'perlerProjects',
  'perlerSources',
  'drawGenerations',
  'drawImages',
  'projects',
  'projectDrafts',
  'comicImages',
  'jobs',
  'labSessions',
  'labSessionImages',
  'generationHistory',
  'growthProjects',
  'growthImages',
] as const

/** 已下线的旧索引；升级时从仍存在的对象表上删除。 */
const REMOVED_INDEXES: Partial<Record<WorkbenchStoreName, readonly string[]>> = {
  characters: ['by-name', 'by-archived'],
  linkImages: ['by-created'],
}

type WorkbenchStoreName =
  | 'settings'
  | 'characters'
  | 'characterImages'
  | 'usageDaily'
  | 'linkProjects'
  | 'linkImages'
  | 'nailProjects'
  | 'nailImages'
  | 'nailRecipeHistory'
  | 'redrawProjects'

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
    indexes: [['by-updated', 'updatedAt']],
  },
  {
    name: 'characterImages',
    options: { keyPath: 'id' },
    indexes: [['by-character', 'characterId']],
  },
  { name: 'usageDaily', options: { keyPath: 'date' } },
  {
    name: 'linkProjects',
    options: { keyPath: 'id' },
    indexes: [['by-updated', 'updatedAt']],
  },
  {
    name: 'linkImages',
    options: { keyPath: 'id' },
    indexes: [['by-draft', 'draftId']],
  },
  {
    name: 'nailProjects',
    options: { keyPath: 'id' },
    indexes: [['by-updated', 'updatedAt']],
  },
  {
    name: 'nailImages',
    options: { keyPath: 'id' },
    indexes: [['by-project', 'projectId']],
  },
  { name: 'nailRecipeHistory', options: { keyPath: 'code' } },
  {
    name: 'redrawProjects',
    options: { keyPath: 'id' },
    indexes: [['by-updated', 'updatedAt']],
  },
]

let dbPromise: Promise<IDBPDatabase<WorkbenchDB>> | null = null

type VersionChangeStore = {
  indexNames: DOMStringList
  createIndex: (name: string, keyPath: string | string[]) => unknown
  deleteIndex: (name: string) => unknown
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

/** 下线模块的表名不在 WorkbenchDB 里，contains 的入参类型因此放宽。 */
function hasStore(db: Pick<IDBPDatabase<WorkbenchDB>, 'objectStoreNames'>, name: string): boolean {
  return (db.objectStoreNames as unknown as DOMStringList).contains(name)
}

/** 列出连接上仍然存在的已下线对象表，空数组表示没有遗留。导出给测试用。 */
export function listRemovedStores(db: Pick<IDBPDatabase<WorkbenchDB>, 'objectStoreNames'>): string[] {
  return REMOVED_STORES.filter((name) => hasStore(db, name))
}

/** 列出连接上仍然存在的已下线索引，空数组表示没有遗留。导出给测试用。 */
export function listRemovedIndexes(db: Pick<IDBPDatabase<WorkbenchDB>, 'objectStoreNames' | 'transaction'>): string[] {
  const present = STORE_SPECS.filter((spec) => db.objectStoreNames.contains(spec.name)).map((spec) => spec.name)
  if (present.length === 0) return []
  const tx = db.transaction(present, 'readonly')
  const stale: string[] = []
  for (const [storeName, indexNames] of Object.entries(REMOVED_INDEXES) as Array<
    [WorkbenchStoreName, readonly string[]]
  >) {
    if (!db.objectStoreNames.contains(storeName)) continue
    const store = tx.objectStore(storeName) as unknown as VersionChangeStore
    for (const indexName of indexNames) {
      if (store.indexNames.contains(indexName)) stale.push(`${storeName}.${indexName}`)
    }
  }
  return stale
}

function removeObsoleteIndexes(
  db: IDBPDatabase<WorkbenchDB>,
  tx: IDBPTransaction<WorkbenchDB, ArrayLike<WorkbenchStoreName>, 'versionchange'>,
): void {
  for (const [storeName, indexNames] of Object.entries(REMOVED_INDEXES) as Array<
    [WorkbenchStoreName, readonly string[]]
  >) {
    if (!hasStore(db, storeName)) continue
    const store = tx.objectStore(storeName) as unknown as VersionChangeStore
    for (const indexName of indexNames) {
      if (store.indexNames.contains(indexName)) store.deleteIndex(indexName)
    }
  }
}

function upgradeDatabase(
  db: IDBPDatabase<WorkbenchDB>,
  _oldVersion: number,
  _newVersion: number | null,
  tx: IDBPTransaction<WorkbenchDB, ArrayLike<WorkbenchStoreName>, 'versionchange'>,
): void {
  const database = db as unknown as { deleteObjectStore: (name: string) => void }
  for (const name of REMOVED_STORES) {
    if (hasStore(db, name)) database.deleteObjectStore(name)
  }
  removeObsoleteIndexes(db, tx)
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
    const removed = listRemovedStores(db)
    const staleIndexes = listRemovedIndexes(db)
    if (gaps.length === 0 && removed.length === 0 && staleIndexes.length === 0) return db
    // 版本号已到但表或索引缺失、仍有下线模块的旧表或旧索引：关闭连接，提一版让 upgrade 补齐/删除。
    const next = db.version + 1
    const stale = [
      ...gaps,
      ...removed.map((name) => `${name}（已下线）`),
      ...staleIndexes.map((name) => `${name}（已移除索引）`),
    ]
    console.warn(`[IndexedDB] 检测到需要修复的 schema（${stale.join('、')}），升级到 v${next} 修复`)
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
