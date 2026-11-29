import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import type { ComposerDraft, IllustrationProject, TaskRecord } from '../types'
import type { ImageRecord } from '../types'
import type { GarmentProject } from '../garment/types'
import type { IpAsset, IpPhoto, IpProject } from '../ip-studio/types'

export interface WorkbenchDB extends DBSchema {
  settings: { key: string; value: unknown }
  tasks: { key: string; value: TaskRecord; indexes: { 'by-created': number } }
  images: {
    key: string
    value: ImageRecord
    indexes: { 'by-task': string; 'by-created': number }
  }
  templates: { key: string; value: import('../types').CustomTemplate }
  illustrationProjects: { key: string; value: IllustrationProject }
  /** 左栏草稿：键固定为 composer（单草稿） */
  drafts: { key: string; value: ComposerDraft }
  /** 个人 IP 工坊：项目元数据、授权照片、生成资产分开存，避免 Blob 反复重写。 */
  ipProjects: { key: string; value: IpProject }
  ipPhotos: { key: string; value: IpPhoto; indexes: { 'by-project': string } }
  ipAssets: { key: string; value: IpAsset; indexes: { 'by-project': string; 'by-release': string } }
  /** 服装拆解：一件服装一个项目，源图与拆解结果同记录 */
  garmentProjects: { key: string; value: GarmentProject }
}

export const DB_NAME = 'image-workbench'
export const DB_VERSION = 8

let dbPromise: Promise<IDBPDatabase<WorkbenchDB>> | null = null

/** 所有领域 Repository 共用的 IndexedDB 连接。 */
export function getDB(): Promise<IDBPDatabase<WorkbenchDB>> {
  if (!dbPromise) {
    dbPromise = openDB<WorkbenchDB>(DB_NAME, DB_VERSION, {
      upgrade(db, _oldVersion) {
        // v7：正文配图替换漫画模块，旧漫画项目按产品决定直接删除。
        if (db.objectStoreNames.contains('mangaProjects' as never)) {
          ;(db as unknown as { deleteObjectStore(name: string): void }).deleteObjectStore('mangaProjects')
        }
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
        if (!db.objectStoreNames.contains('illustrationProjects')) {
          db.createObjectStore('illustrationProjects', { keyPath: 'id' })
        }
        if (!db.objectStoreNames.contains('drafts')) {
          db.createObjectStore('drafts')
        }
        // v6：个人 IP 工坊。
        if (!db.objectStoreNames.contains('ipProjects')) {
          db.createObjectStore('ipProjects', { keyPath: 'id' })
        }
        if (!db.objectStoreNames.contains('ipPhotos')) {
          const photos = db.createObjectStore('ipPhotos', { keyPath: 'id' })
          photos.createIndex('by-project', 'projectId')
        }
        if (!db.objectStoreNames.contains('ipAssets')) {
          const assets = db.createObjectStore('ipAssets', { keyPath: 'id' })
          assets.createIndex('by-project', 'projectId')
          assets.createIndex('by-release', 'release')
        }
        // v8：服装拆解工作区。
        if (!db.objectStoreNames.contains('garmentProjects')) {
          db.createObjectStore('garmentProjects', { keyPath: 'id' })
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
