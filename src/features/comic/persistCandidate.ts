/** 把生成结果从 data URL 落成 comicImages Blob；失败时返回 null，UI 退回内联 URL。 */
import { putComicImage } from '@/lib/db/comicImages'
import type { ComicImageKind, ComicImageRecord } from '@/lib/db/types'
import { dataUrlToBlob } from '@/lib/image-data'

async function imageSize(blob: Blob): Promise<{ width: number; height: number }> {
  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(blob)
    try {
      return { width: bitmap.width, height: bitmap.height }
    } finally {
      bitmap.close()
    }
  }
  return { width: 0, height: 0 }
}

export async function persistComicImage(input: {
  projectId: string
  pageId?: string | null
  slot?: 0 | 1 | null
  kind: ComicImageKind
  dataUrl: string
  prompt?: string
  negativePrompt?: string
  seed?: number | null
  score?: number | null
}): Promise<ComicImageRecord | null> {
  if (!input.dataUrl.startsWith('data:image/')) return null
  try {
    const blob = dataUrlToBlob(input.dataUrl)
    const { width, height } = await imageSize(blob)
    const record: ComicImageRecord = {
      id: crypto.randomUUID(),
      projectId: input.projectId,
      pageId: input.pageId ?? null,
      slot: input.slot ?? null,
      kind: input.kind,
      blob,
      mime: blob.type || 'image/png',
      width,
      height,
      createdAt: Date.now(),
      prompt: input.prompt,
      negativePrompt: input.negativePrompt,
      seed: input.seed ?? null,
      score: input.score ?? null,
    }
    await putComicImage(record)
    return record
  } catch (error) {
    console.warn('[comic] 候选图落库失败，保留内联地址', error)
    return null
  }
}
