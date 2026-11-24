import type { CustomTemplate } from '../types'
import { getDB } from './core'

export async function listCustomTemplates(): Promise<CustomTemplate[]> {
  const db = await getDB()
  const templates = await db.getAll('templates')
  return templates.sort((a, b) => b.createdAt - a.createdAt)
}

export async function putCustomTemplate(template: CustomTemplate): Promise<void> {
  const db = await getDB()
  await db.put('templates', template)
}

export async function deleteCustomTemplate(id: string): Promise<void> {
  const db = await getDB()
  await db.delete('templates', id)
}
