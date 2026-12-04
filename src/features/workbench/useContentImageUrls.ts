/** 把 contentImages 的 Blob 批量换成 object URL；卸载时统一释放。 */

import { useEffect, useMemo, useState } from 'react'
import { getContentImage } from '@/lib/db/contentImages'

export function useContentImageUrls(ids: string[]): Record<string, string> {
  const key = useMemo(() => [...new Set(ids.filter(Boolean))].join('|'), [ids])
  const [urls, setUrls] = useState<Record<string, string>>({})

  useEffect(() => {
    const list = key ? key.split('|') : []
    if (list.length === 0) {
      setUrls({})
      return
    }

    let active = true
    const created: string[] = []
    void Promise.all(
      list.map(async (id) => {
        const record = await getContentImage(id)
        if (!record) return null
        const url = URL.createObjectURL(record.blob)
        created.push(url)
        return [id, url] as const
      }),
    ).then((entries) => {
      if (!active) {
        for (const url of created) URL.revokeObjectURL(url)
        return
      }
      setUrls(Object.fromEntries(entries.filter((entry): entry is readonly [string, string] => entry !== null)))
    })

    return () => {
      active = false
      for (const url of created) URL.revokeObjectURL(url)
    }
  }, [key])

  return urls
}
