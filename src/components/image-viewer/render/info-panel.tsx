import { X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { IconButton } from '@/components/ui'
import { formatDateTime } from '@/lib/date-time'
import { imageSourceToBlob } from '../extensions/source'
import { filenameFor, formatBytes, formatImageType } from '../normalize'
import type { ViewerI18n, ViewerImage } from '../types'

interface InfoPanelProps {
  image: ViewerImage
  naturalSize: { width: number; height: number } | null
  i18n: ViewerI18n
  onClose: () => void
}

function metaValue(value: string | number | boolean | null): string {
  if (value === null) return '—'
  if (typeof value === 'boolean') return value ? '是' : '否'
  return String(value)
}

function textValue(value: unknown): string | null {
  if (typeof value === 'string' && value.trim()) return value.trim()
  if (typeof value === 'number' && Number.isFinite(value)) return String(value)
  return null
}

function exposureValue(value: unknown): string | null {
  if (typeof value !== 'number' || value <= 0) return null
  if (value >= 1) return `${value.toFixed(1)} 秒`
  return `1/${Math.round(1 / value)} 秒`
}

export function InfoPanel({ image, naturalSize, i18n, onClose }: InfoPanelProps) {
  const source = typeof image.src === 'string' ? image.src : ''
  const filename = filenameFor(image, source)
  const width = naturalSize?.width ?? image.width
  const height = naturalSize?.height ?? image.height
  const dimensions = width && height ? `${width} × ${height}` : '—'
  const size = formatBytes(image.byteSize)
  const createdAt = image.createdAt ? formatDateTime(image.createdAt) : null
  const metaEntries = Object.entries(image.meta ?? {})
  const [exif, setExif] = useState<Array<[string, string]>>([])
  const [exifState, setExifState] = useState<'loading' | 'ready' | 'error'>('loading')

  useEffect(() => {
    let cancelled = false
    const controller = new AbortController()
    const timeout = window.setTimeout(() => controller.abort(), 10_000)
    setExif([])
    setExifState('loading')

    void (async () => {
      try {
        const blob = await imageSourceToBlob(image.src, controller.signal)
        const { default: exifr } = await import('exifr')
        const data: unknown = await exifr.parse(blob, {
          pick: ['Make', 'Model', 'LensModel', 'FNumber', 'ExposureTime', 'ISO', 'DateTimeOriginal'],
        })
        if (!data || typeof data !== 'object') throw new Error('no exif')

        const record = data as Record<string, unknown>
        const camera = [textValue(record.Make), textValue(record.Model)].filter(Boolean).join(' ')
        const rows: Array<[string, string]> = []
        const push = (label: string, value: string | null) => {
          if (value) rows.push([label, value])
        }

        push('相机', camera || null)
        push('镜头', textValue(record.LensModel))
        push('光圈', typeof record.FNumber === 'number' ? `f/${record.FNumber}` : textValue(record.FNumber))
        push('快门', exposureValue(record.ExposureTime))
        push('ISO', textValue(record.ISO))
        push(
          '拍摄时间',
          record.DateTimeOriginal instanceof Date
            ? formatDateTime(record.DateTimeOriginal)
            : textValue(record.DateTimeOriginal),
        )

        if (cancelled) return
        setExif(rows)
        setExifState(rows.length > 0 ? 'ready' : 'error')
      } catch {
        if (!cancelled) setExifState('error')
      } finally {
        window.clearTimeout(timeout)
      }
    })()

    return () => {
      cancelled = true
      window.clearTimeout(timeout)
      controller.abort()
    }
  }, [image.src])

  return (
    <aside
      aria-label={i18n.imageInfo}
      className="pointer-events-auto fixed right-4 top-4 z-[10000] flex max-h-[calc(100vh-2rem)] w-80 max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-xl border border-line bg-panel text-ink shadow-paper"
    >
      <header className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
        <h2 className="text-xs font-semibold">{i18n.imageInfo}</h2>
        <IconButton size="sm" label={i18n.closeInfo} onClick={onClose}>
          <X className="h-3.5 w-3.5" />
        </IconButton>
      </header>

      <div className="min-h-0 overflow-y-auto px-4 py-3">
        <dl className="space-y-2 text-[11px] leading-5">
          <div className="flex gap-2">
            <dt className="w-16 shrink-0 text-ink-3">{i18n.fileName}</dt>
            <dd className="min-w-0 break-all text-ink-2">{filename}</dd>
          </div>
          <div className="flex gap-2">
            <dt className="w-16 shrink-0 text-ink-3">{i18n.dimensions}</dt>
            <dd className="text-ink-2">{dimensions}</dd>
          </div>
          <div className="flex gap-2">
            <dt className="w-16 shrink-0 text-ink-3">{i18n.format}</dt>
            <dd className="text-ink-2">{formatImageType(image, source)}</dd>
          </div>
          {size ? (
            <div className="flex gap-2">
              <dt className="w-16 shrink-0 text-ink-3">{i18n.fileSize}</dt>
              <dd className="text-ink-2">{size}</dd>
            </div>
          ) : null}
          {createdAt ? (
            <div className="flex gap-2">
              <dt className="w-16 shrink-0 text-ink-3">{i18n.createdAt}</dt>
              <dd className="text-ink-2">{createdAt}</dd>
            </div>
          ) : null}
        </dl>

        <div className="mt-4 border-t border-line pt-3">
          <p className="mb-2 text-[11px] font-medium text-ink-3">EXIF</p>
          {exifState === 'loading' ? (
            <p className="text-[11px] text-ink-3">读取中…</p>
          ) : exifState === 'error' || exif.length === 0 ? (
            <p className="text-[11px] text-ink-3">没有可读取的 EXIF</p>
          ) : (
            <dl className="space-y-1.5 text-[11px] leading-5">
              {exif.map(([label, value]) => (
                <div key={label} className="flex gap-2">
                  <dt className="w-16 shrink-0 text-ink-3">{label}</dt>
                  <dd className="min-w-0 break-words text-ink-2">{value}</dd>
                </div>
              ))}
            </dl>
          )}
          <p className="mt-1 text-[10px] text-ink-3">GPS 默认隐藏</p>
        </div>

        {metaEntries.length > 0 ? (
          <div className="mt-4 border-t border-line pt-3">
            <p className="mb-2 text-[11px] font-medium text-ink-3">{i18n.metadata}</p>
            <dl className="space-y-1.5 text-[11px] leading-5">
              {metaEntries.map(([key, value]) => (
                <div key={key} className="flex gap-2">
                  <dt className="w-20 shrink-0 truncate text-ink-3" title={key}>
                    {key}
                  </dt>
                  <dd className="min-w-0 break-words text-ink-2">{metaValue(value)}</dd>
                </div>
              ))}
            </dl>
          </div>
        ) : null}
      </div>
    </aside>
  )
}
