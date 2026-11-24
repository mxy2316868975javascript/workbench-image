/** 通用异步图片：支持本地 Blob、远程地址、按需 resolve，以及远程图回退。 */
import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { useObjectUrl } from './useObjectUrl'

interface AsyncImageProps {
  /** 本地 Blob（与 src / resolve 三选一，优先级最高） */
  blob?: Blob | null
  /** 远程或已有地址 */
  src?: string
  /** 按需异步解析（例如按 id 从 IndexedDB 取 Blob） */
  resolve?: () => Promise<Blob | string | undefined>
  /** 远程图加载失败时切换的备用地址 */
  fallbackSrc?: string
  alt?: string
  className?: string
  loading?: 'eager' | 'lazy'
  draggable?: boolean
  /** 图片最终加载失败（回退源也失败）时通知调用方 */
  onError?: () => void
  /** 无图源或加载失败时的占位 */
  placeholder?: ReactNode
}

export function AsyncImage({
  blob,
  src,
  resolve,
  fallbackSrc,
  alt,
  className,
  loading,
  draggable = false,
  onError,
  placeholder = null,
}: AsyncImageProps) {
  const [resolvedBlob, setResolvedBlob] = useState<Blob>()
  const [resolvedString, setResolvedString] = useState<string>()
  const [fallbackApplied, setFallbackApplied] = useState(false)
  const [failed, setFailed] = useState(false)
  // 调用方通常内联传 resolve，用 ref 取最新值，避免每次渲染重复请求
  const resolveRef = useRef(resolve)
  resolveRef.current = resolve
  const hasResolver = !!resolve

  useEffect(() => {
    setResolvedBlob(undefined)
    setResolvedString(undefined)
    setFallbackApplied(false)
    setFailed(false)
    if (blob || src || !hasResolver) return
    let alive = true
    void resolveRef
      .current?.()
      .then((value) => {
        if (!alive) return
        if (value instanceof Blob) setResolvedBlob(value)
        else if (typeof value === 'string') setResolvedString(value)
      })
      .catch(() => {
        /* 解析失败保持占位，由调用方决定是否重试 */
      })
    return () => {
      alive = false
    }
  }, [blob, src, hasResolver])

  const activeBlob = blob ?? resolvedBlob
  const objectUrl = useObjectUrl(activeBlob)
  const candidate = src ?? resolvedString ?? objectUrl
  const displaySrc = fallbackApplied && fallbackSrc ? fallbackSrc : candidate

  if (!displaySrc || failed) return <>{placeholder}</>

  return (
    <img
      src={displaySrc}
      alt={alt ?? ''}
      className={className}
      loading={loading}
      draggable={draggable}
      onError={() => {
        if (!fallbackApplied && fallbackSrc) {
          setFallbackApplied(true)
          return
        }
        setFailed(true)
        onError?.()
      }}
    />
  )
}
