import { getDB } from './core'

/** settings store 中供各领域复用的独立键值记录。 */
export async function getKV<T>(key: string): Promise<T | undefined> {
  const db = await getDB()
  return (await db.get('settings', key)) as T | undefined
}

export async function setKV(key: string, value: unknown): Promise<void> {
  const db = await getDB()
  await db.put('settings', value, key)
}

export async function deleteKV(key: string): Promise<void> {
  const db = await getDB()
  await db.delete('settings', key)
}
