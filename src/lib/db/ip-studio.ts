/** 个人 IP 工坊 IndexedDB 仓储。 */
import type { IpAsset, IpPhoto, IpProject } from '../ip-studio/types'
import type { ReverseIpCharacter } from '../types'
import { getDB } from './core'
import { loadIpLibrary, saveIpLibrary } from './reverse'

export async function loadIpProjects(): Promise<IpProject[]> {
  const db = await getDB()
  return db.getAll('ipProjects')
}

export async function loadIpProject(id: string): Promise<IpProject | undefined> {
  const db = await getDB()
  return db.get('ipProjects', id)
}

export async function saveIpProject(project: IpProject): Promise<void> {
  const db = await getDB()
  await db.put('ipProjects', project)
}

export async function saveIpProjects(projects: IpProject[]): Promise<void> {
  const db = await getDB()
  const tx = db.transaction('ipProjects', 'readwrite')
  for (const project of projects) await tx.store.put(project)
  await tx.done
}

export async function deleteIpProject(id: string): Promise<void> {
  const db = await getDB()
  const tx = db.transaction(['ipProjects', 'ipPhotos', 'ipAssets'], 'readwrite')
  tx.objectStore('ipProjects').delete(id)
  const photoKeys = await tx.objectStore('ipPhotos').index('by-project').getAllKeys(id)
  for (const key of photoKeys) tx.objectStore('ipPhotos').delete(key)
  const assetKeys = await tx.objectStore('ipAssets').index('by-project').getAllKeys(id)
  for (const key of assetKeys) tx.objectStore('ipAssets').delete(key)
  await tx.done
}

export async function loadIpPhotos(projectId: string): Promise<IpPhoto[]> {
  const db = await getDB()
  return db.getAllFromIndex('ipPhotos', 'by-project', projectId)
}

export async function saveIpPhoto(photo: IpPhoto): Promise<void> {
  const db = await getDB()
  await db.put('ipPhotos', photo)
}

export async function deleteIpPhoto(id: string): Promise<void> {
  const db = await getDB()
  await db.delete('ipPhotos', id)
}

export async function loadIpAssets(projectId: string): Promise<IpAsset[]> {
  const db = await getDB()
  return db.getAllFromIndex('ipAssets', 'by-project', projectId)
}

export async function getIpAsset(id: string): Promise<IpAsset | undefined> {
  const db = await getDB()
  return db.get('ipAssets', id)
}

export async function saveIpAsset(asset: IpAsset): Promise<void> {
  const db = await getDB()
  await db.put('ipAssets', asset)
}

export async function saveIpAssets(assets: IpAsset[]): Promise<void> {
  const db = await getDB()
  const tx = db.transaction('ipAssets', 'readwrite')
  for (const asset of assets) await tx.store.put(asset)
  await tx.done
}

export async function deleteIpAsset(id: string): Promise<void> {
  const db = await getDB()
  await db.delete('ipAssets', id)
}

/** 旧版 IP 库仍从原 KV 读取，用于一次性迁移。 */
export async function loadLegacyIpCharacters() {
  return loadIpLibrary()
}

/** 回写旧版 IP 库：迁移完成或删除旧版 IP 后要清掉对应条目，避免下次启动重新迁移。 */
export async function saveLegacyIpCharacters(characters: ReverseIpCharacter[]) {
  await saveIpLibrary(characters)
}
