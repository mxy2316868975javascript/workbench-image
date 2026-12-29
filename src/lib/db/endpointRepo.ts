/** 端点本地覆盖：复用 IndexedDB 的 settings 表，不升级库版本。 */

import { getDB } from './core'

const ENDPOINT_SETTINGS_KEY = 'endpoints'

export async function loadEndpointSettings(): Promise<unknown> {
  const db = await getDB()
  return (await db.get('settings', ENDPOINT_SETTINGS_KEY)) ?? null
}

export async function saveEndpointSettings(value: unknown): Promise<void> {
  const db = await getDB()
  await db.put('settings', value, ENDPOINT_SETTINGS_KEY)
}

export async function clearEndpointSettings(): Promise<void> {
  const db = await getDB()
  await db.delete('settings', ENDPOINT_SETTINGS_KEY)
}
