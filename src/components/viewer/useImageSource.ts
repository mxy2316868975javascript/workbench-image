import { useCallback, useEffect, useRef, useState } from 'react'
import type { ViewerItem } from './types'
import { useObjectUrl } from './useObjectUrl'

export interface ResolvedImage {
  /** 可直接给 img src 的地址（Blob 已转 object URL） */
  src: string | undefined
  /** 原始 Blob，供下载使用；远程图或未解析时为 undefined */
  blob: Blob | undefined
  loading: boolean
  error: string | undefined
  retry: () => void
}

/**
 * 统一解析 ViewerItem 的图源：优先 src，其次 resolveSrc()。
 * 用递增的 attempt 与 alive 标记丢弃切图后过期的异步结果。
 */
export function useImageSource(item: ViewerItem | undefined): ResolvedImage {
  const [resolved, setResolved] = useState<Blob | string>()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string>()
  const [attempt, setAttempt] = useState(0)
  // 调用方通常内联传 resolveSrc，用 ref 取最新值，避免每次渲染重跑解析
  const resolveRef = useRef(item?.resolveSrc)
  resolveRef.current = item?.resolveSrc

  const itemId = item?.id
  const directSrc = item?.src

  useEffect(() => {
    setError(undefined)
    if (directSrc) {
      setResolved(directSrc)
      setLoading(false)
      return
    }
    const resolver = resolveRef.current
    if (!resolver) {
      setResolved(undefined)
      setLoading(false)
      setError('没有可用的图片数据')
      return
    }
    let alive = true
    setResolved(undefined)
    setLoading(true)
    void resolver()
      .then((value) => {
        if (!alive) return
        setResolved(value)
        setLoading(false)
        if (!value) setError('图片数据不存在')
      })
      .catch((err) => {
        if (!alive) return
        setResolved(undefined)
        setLoading(false)
        setError(err instanceof Error ? err.message : String(err))
      })
    return () => {
      alive = false
    }
  }, [itemId, directSrc, attempt])

  const blob = resolved instanceof Blob ? resolved : undefined
  const objectUrl = useObjectUrl(blob)
  const stringSrc = typeof resolved === 'string' ? resolved : undefined
  const src = stringSrc ?? objectUrl
  const retry = useCallback(() => setAttempt((n) => n + 1), [])

  return { src, blob, loading, error, retry }
}
