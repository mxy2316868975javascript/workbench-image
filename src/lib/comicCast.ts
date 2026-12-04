/** 角色组参考图解析：优先角色卡图片，其次项目图片（兼容旧草稿迁移）。 */
import { getCharacterImage } from './characters/repo'
import type { ComicCastMember } from './comic'
import { getComicImage } from './db/comicImages'
import { blobToDataUrl } from './image-data'

export async function resolveCastReferences(cast: ComicCastMember[]): Promise<Map<string, string[]>> {
  const result = new Map<string, string[]>()
  for (const member of cast) {
    const urls: string[] = []
    for (const id of member.referenceIds.slice(0, 2)) {
      const characterImage = await getCharacterImage(id)
      if (characterImage) {
        urls.push(await blobToDataUrl(characterImage.blob))
        continue
      }
      const comicImage = await getComicImage(id)
      if (comicImage) urls.push(await blobToDataUrl(comicImage.blob))
    }
    result.set(member.id, urls)
  }
  return result
}

export async function resolveComicReferenceIds(ids: string[]): Promise<string[]> {
  const urls: string[] = []
  for (const id of ids.slice(0, 3)) {
    const image = await getComicImage(id)
    if (image) urls.push(await blobToDataUrl(image.blob))
  }
  return urls
}
