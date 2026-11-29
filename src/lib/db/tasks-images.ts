import type { ImageRecord, TaskRecord } from '../types'
import { getDB } from './core'

export async function putTask(task: TaskRecord): Promise<void> {
  const db = await getDB()
  await db.put('tasks', task)
}

export async function getTask(id: string): Promise<TaskRecord | undefined> {
  const db = await getDB()
  return db.get('tasks', id)
}

export async function deleteTask(id: string): Promise<void> {
  const db = await getDB()
  const tx = db.transaction(['tasks', 'images'], 'readwrite')
  await tx.objectStore('tasks').delete(id)
  const idx = tx.objectStore('images').index('by-task')
  let cursor = await idx.openCursor(IDBKeyRange.only(id))
  while (cursor) {
    await cursor.delete()
    cursor = await cursor.continue()
  }
  await tx.done
}

export async function listTasks(limit = 100, offset = 0): Promise<TaskRecord[]> {
  const db = await getDB()
  const idx = db.transaction('tasks').store.index('by-created')
  const out: TaskRecord[] = []
  let cursor = await idx.openCursor(null, 'prev')
  let skipped = 0
  while (cursor && out.length < limit) {
    if (skipped < offset) {
      skipped++
      cursor = await cursor.continue()
      continue
    }
    out.push(cursor.value)
    cursor = await cursor.continue()
  }
  return out
}

/** 全量读取任务，供备份导出使用。 */
export async function getAllTasks(): Promise<TaskRecord[]> {
  const db = await getDB()
  return db.getAll('tasks')
}

export async function putImage(image: ImageRecord): Promise<void> {
  const db = await getDB()
  await db.put('images', image)
}

export async function getImage(id: string): Promise<ImageRecord | undefined> {
  const db = await getDB()
  return db.get('images', id)
}

export async function getImagesByTask(taskId: string): Promise<ImageRecord[]> {
  const db = await getDB()
  const idx = db.transaction('images').store.index('by-task')
  return idx.getAll(taskId)
}

/** 全量读取图片，供备份导出使用。 */
export async function getAllImages(): Promise<ImageRecord[]> {
  const db = await getDB()
  return db.getAll('images')
}

export async function deleteImage(id: string): Promise<void> {
  const db = await getDB()
  await db.delete('images', id)
}

export async function countImages(): Promise<number> {
  const db = await getDB()
  return db.count('images')
}

/** 清空任务与图片，保留 settings、templates、illustrationProjects 和 drafts。 */
export async function clearAllData(): Promise<void> {
  const db = await getDB()
  const tx = db.transaction(['tasks', 'images'], 'readwrite')
  await Promise.all([tx.objectStore('tasks').clear(), tx.objectStore('images').clear()])
  await tx.done
}

/** 将上次会话遗留的图片任务标记为失败。 */
export async function sweepStaleImages(): Promise<number> {
  const db = await getDB()
  const tx = db.transaction('images', 'readwrite')
  let cursor = await tx.store.openCursor()
  let count = 0
  const stale = new Set(['pending', 'generating', 'downloading'])
  while (cursor) {
    const record = cursor.value
    if (stale.has(record.status)) {
      record.status = 'failed'
      record.error = '应用关闭或页面刷新导致中断，可重试'
      record.doneAt = Date.now()
      record.logs = [
        ...record.logs,
        { t: Date.now(), level: 'error' as const, text: '会话中断，任务标记为失败' },
      ].slice(-500)
      await cursor.update(record)
      count++
    }
    cursor = await cursor.continue()
  }
  await tx.done
  return count
}

export async function estimateStorage(): Promise<{ usage: number; quota: number }> {
  try {
    if (navigator.storage?.estimate) {
      const { usage = 0, quota = 0 } = await navigator.storage.estimate()
      return { usage, quota }
    }
  } catch {
    /* 某些隐私模式会拒绝 estimate，按未知处理，不影响启动 */
  }
  return { usage: 0, quota: 0 }
}
