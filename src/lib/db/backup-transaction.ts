import type { IDBPDatabase } from 'idb'
import type { WorkbenchDB } from './core'
import { getDB } from './core'
import { DEFAULT_ILLUSTRATION_SETTINGS } from '../types'
import type {
  CustomTemplate,
  IllustrationProject,
  IllustrationSettings,
  ImageRecord,
  Settings,
  TaskRecord,
} from '../types'
import { FALLBACK_SETTINGS } from './settings-defaults'

export interface RestoreData {
  tasks: TaskRecord[]
  images: ImageRecord[]
  customTemplates: CustomTemplate[]
  illustrationProjects: IllustrationProject[]
  appSettings: Omit<Settings, 'apiKey'>
  illustrationSettings: Omit<IllustrationSettings, 'textApiKey'>
}

/**
 * 跨领域备份恢复必须保持单事务，避免只恢复半套数据。
 * API Key 始终保留当前浏览器中的值。
 */
export async function restoreAllData(data: RestoreData): Promise<void> {
  const db: IDBPDatabase<WorkbenchDB> = await getDB()
  const tx = db.transaction(
    ['tasks', 'images', 'templates', 'illustrationProjects', 'settings'],
    'readwrite',
  )
  const tasksStore = tx.objectStore('tasks')
  const imagesStore = tx.objectStore('images')
  const templatesStore = tx.objectStore('templates')
  const illustrationStore = tx.objectStore('illustrationProjects')
  const settingsStore = tx.objectStore('settings')

  await Promise.all([
    tasksStore.clear(),
    imagesStore.clear(),
    templatesStore.clear(),
    illustrationStore.clear(),
  ])

  const [currentApp, currentIllustration] = await Promise.all([
    settingsStore.get('app') as Promise<Settings | undefined>,
    settingsStore.get('illustration') as Promise<IllustrationSettings | undefined>,
  ])

  await Promise.all([
    ...data.tasks.map((task: TaskRecord) => tasksStore.put(task)),
    ...data.images.map((image: ImageRecord) => imagesStore.put(image)),
    ...data.customTemplates.map((template: CustomTemplate) => templatesStore.put(template)),
    ...data.illustrationProjects.map((project: IllustrationProject) =>
      illustrationStore.put(project),
    ),
    settingsStore.put(
      { ...FALLBACK_SETTINGS, ...currentApp, ...data.appSettings, apiKey: currentApp?.apiKey ?? '' },
      'app',
    ),
    settingsStore.put(
      {
        ...DEFAULT_ILLUSTRATION_SETTINGS,
        ...currentIllustration,
        ...data.illustrationSettings,
        textApiKey: currentIllustration?.textApiKey ?? '',
      },
      'illustration',
    ),
  ])
  await tx.done
}
