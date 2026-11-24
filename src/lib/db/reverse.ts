import { DEFAULT_VISION_SETTINGS } from '../types'
import type { ImageReverseDraft, ReverseIpCharacter, ReverseProject, VisionSettings } from '../types'
import { deleteKV, getKV, setKV } from './kv'

export async function loadVisionSettings(): Promise<VisionSettings> {
  try {
    const saved = (await getKV<Partial<VisionSettings>>('vision')) ?? {}
    return { ...DEFAULT_VISION_SETTINGS, ...saved }
  } catch {
    return { ...DEFAULT_VISION_SETTINGS }
  }
}

export async function saveVisionSettings(settings: VisionSettings): Promise<void> {
  await setKV('vision', settings)
}

export async function loadReverseProject(): Promise<ReverseProject | undefined> {
  return getKV<ReverseProject>('reverse-project')
}

export async function saveReverseProject(project: ReverseProject): Promise<void> {
  await setKV('reverse-project', project)
}

export async function deleteReverseProject(): Promise<void> {
  await deleteKV('reverse-project')
}

/** 独立图片反推草稿，与反推项目分开保存。 */
export async function loadImageReverseDraft(): Promise<ImageReverseDraft | undefined> {
  return getKV<ImageReverseDraft>('image-reverse-draft')
}

export async function saveImageReverseDraft(draft: ImageReverseDraft): Promise<void> {
  await setKV('image-reverse-draft', draft)
}

export async function deleteImageReverseDraft(): Promise<void> {
  await deleteKV('image-reverse-draft')
}

/** 全局原创 IP 库，切换项目时仍可复用。 */
export async function loadIpLibrary(): Promise<ReverseIpCharacter[]> {
  const saved = await getKV<ReverseIpCharacter[]>('reverse-ip-library')
  return Array.isArray(saved) ? saved : []
}

export async function saveIpLibrary(characters: ReverseIpCharacter[]): Promise<void> {
  await setKV('reverse-ip-library', characters)
}
