import type { IDBPDatabase } from 'idb'
import type { WorkbenchDB } from './core'
import { getDB } from './core'
import { DEFAULT_MANGA_SETTINGS } from '../types'
import type { MangaProject, MangaSettings, Settings, TaskRecord, ImageRecord, CustomTemplate } from '../types'
import { FALLBACK_SETTINGS } from './settings-defaults'

export interface RestoreData {
  tasks: TaskRecord[]
  images: ImageRecord[]
  customTemplates: CustomTemplate[]
  mangaProjects: MangaProject[]
  appSettings: Omit<Settings, 'apiKey'>
  mangaSettings: Omit<MangaSettings, 'textApiKey'>
}

/**
 * 跨领域备份恢复必须保持单事务，避免只恢复半套数据。
 * API Key 始终保留当前浏览器中的值。
 */
export async function restoreAllData(data: RestoreData): Promise<void> {
  const db: IDBPDatabase<WorkbenchDB> = await getDB()
  const tx = db.transaction(['tasks', 'images', 'templates', 'mangaProjects', 'settings'], 'readwrite')
  const tasksStore = tx.objectStore('tasks')
  const imagesStore = tx.objectStore('images')
  const templatesStore = tx.objectStore('templates')
  const mangaStore = tx.objectStore('mangaProjects')
  const settingsStore = tx.objectStore('settings')

  await Promise.all([
    tasksStore.clear(),
    imagesStore.clear(),
    templatesStore.clear(),
    mangaStore.clear(),
  ])

  const [currentApp, currentManga] = await Promise.all([
    settingsStore.get('app') as Promise<Settings | undefined>,
    settingsStore.get('manga') as Promise<MangaSettings | undefined>,
  ])

  await Promise.all([
    ...data.tasks.map((task: TaskRecord) => tasksStore.put(task)),
    ...data.images.map((image: ImageRecord) => imagesStore.put(image)),
    ...data.customTemplates.map((template: CustomTemplate) => templatesStore.put(template)),
    ...data.mangaProjects.map((project: MangaProject) => mangaStore.put(project)),
    settingsStore.put(
      { ...FALLBACK_SETTINGS, ...currentApp, ...data.appSettings, apiKey: currentApp?.apiKey ?? '' },
      'app',
    ),
    settingsStore.put(
      {
        ...DEFAULT_MANGA_SETTINGS,
        ...currentManga,
        ...data.mangaSettings,
        textApiKey: currentManga?.textApiKey ?? '',
      },
      'manga',
    ),
  ])
  await tx.done
}
