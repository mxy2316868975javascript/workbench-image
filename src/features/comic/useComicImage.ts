/** 把 comicImages 里的 Blob 换成 object URL，按引用计数复用并在卸载时释放。 */
import { useEffect, useState } from 'react'
import { getComicImage } from '@/lib/db/comicImages'

interface Entry {
  url: string
  refs: number
}

const cache = new Map<string, Entry>()

function acquire(id: string): Entry | null {
  const existing = cache.get(id)
  if (existing) {
    existing.refs += 1
    return existing
  }
  return null
}

function release(id: string): void {
  const entry = cache.get(id)
  if (!entry) return
  entry.refs -= 1
  if (entry.refs <= 0) {
    URL.revokeObjectURL(entry.url)
    cache.delete(id)
  }
}

export function useComicImage(imageId: string | null | undefined): string | null {
  const [url, setUrl] = useState<string | null>(() => (imageId ? (cache.get(imageId)?.url ?? null) : null))

  useEffect(() => {
    if (!imageId) {
      setUrl(null)
      return
    }

    const cached = acquire(imageId)
    if (cached) {
      setUrl(cached.url)
      return () => release(imageId)
    }

    let active = true
    void getComicImage(imageId).then((record) => {
      if (!active || !record) return
      const current = cache.get(imageId)
      if (current) {
        current.refs += 1
        setUrl(current.url)
        return
      }
      const next = { url: URL.createObjectURL(record.blob), refs: 1 }
      cache.set(imageId, next)
      setUrl(next.url)
    })

    return () => {
      active = false
      release(imageId)
    }
  }, [imageId])

  return url
}

/** 非 Hook 场景（批量导出、重绘底图）直接取一个临时 URL，调用方负责 revoke。 */
export async function createComicImageUrl(imageId: string): Promise<string | null> {
  const record = await getComicImage(imageId)
  return record ? URL.createObjectURL(record.blob) : null
}
