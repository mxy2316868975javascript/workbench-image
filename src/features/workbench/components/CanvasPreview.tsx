import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Badge } from '@/components/ui'
import { CONTENT_PAGE_HEIGHT, CONTENT_PAGE_WIDTH } from '@/lib/content/constants'
import { layoutTextBlock } from '@/lib/content/render/layout'
import { renderContentPage } from '@/lib/content/render/page'
import { resolvePageTextBlocks, seedFromPost } from '@/lib/content/render/template'
import { messageOf } from '@/lib/errors'
import { loadImage } from '@/lib/image-data'
import type { CanvasPreviewProps } from '../contracts'

/** 预览和导出共用 renderContentPage；这里只负责加载图片、等字体、驱动重绘。 */
export function CanvasPreview({ post, page, template, ipProfile, imageUrls, fontFamily, onError }: CanvasPreviewProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const onErrorRef = useRef(onError)
  onErrorRef.current = onError

  const blocks = useMemo(() => resolvePageTextBlocks(page, template, seedFromPost(post, page)), [page, template, post])
  const renderPage = useMemo(() => ({ ...page, textBlocks: blocks }), [page, blocks])

  const selectedSources = useMemo(() => {
    const sources: Record<string, string> = {}
    for (const panel of page.panels) {
      const url = panel.selectedImageId ? imageUrls[panel.selectedImageId] : undefined
      if (url) sources[panel.id] = url
    }
    return sources
  }, [page.panels, imageUrls])

  const [images, setImages] = useState<Record<string, HTMLImageElement | null>>({})
  const [failedImages, setFailedImages] = useState(0)

  useEffect(() => {
    let cancelled = false
    const entries = Object.entries(selectedSources)
    if (entries.length === 0) {
      setImages({})
      setFailedImages(0)
      return
    }
    void Promise.all(
      entries.map(async ([panelId, url]) => {
        try {
          const image = await loadImage(url)
          return [panelId, image] as const
        } catch {
          return [panelId, null] as const
        }
      }),
    ).then((loaded) => {
      if (cancelled) return
      const next: Record<string, HTMLImageElement | null> = {}
      let failed = 0
      for (const [panelId, image] of loaded) {
        next[panelId] = image
        if (!image) failed += 1
      }
      setImages(next)
      setFailedImages(failed)
      if (failed > 0) onErrorRef.current?.(`${failed} 张已选图片加载失败，预览显示占位`)
    })
    return () => {
      cancelled = true
    }
  }, [selectedSources])

  const allText = useMemo(
    () =>
      blocks
        .map((block) => block.content)
        .filter(Boolean)
        .join('\n'),
    [blocks],
  )
  const [fontReady, setFontReady] = useState(!fontFamily.trim())

  useEffect(() => {
    const family = fontFamily.trim()
    if (!family) {
      setFontReady(true)
      return
    }
    let cancelled = false
    setFontReady(false)
    void document.fonts.load(`64px "${family}"`, allText || '内容预览').then(
      () => {
        if (!cancelled) setFontReady(true)
      },
      () => {
        // 字体不可用时退回系统字体，不阻断预览。
        if (!cancelled) setFontReady(true)
      },
    )
    return () => {
      cancelled = true
    }
  }, [fontFamily, allText])

  useLayoutEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    try {
      renderContentPage(canvas, renderPage, template, images, fontReady ? fontFamily : 'sans-serif')
    } catch (error) {
      onErrorRef.current?.(messageOf(error))
    }
  }, [renderPage, template, images, fontReady, fontFamily])

  const overflowCount = useMemo(
    () => blocks.filter((block) => block.content.trim() && layoutTextBlock(block).overflow).length,
    [blocks],
  )
  const missingCount = page.panels.filter((panel) => !panel.selectedImageId || !selectedSources[panel.id]).length

  return (
    <section className="flex min-w-0 flex-col gap-3 rounded-2xl border border-line bg-panel p-4">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <h2 className="text-sm font-semibold text-ink">成页预览</h2>
          <Badge tone="muted">第 {page.order + 1} 页</Badge>
          <span className="font-mono text-[11px] text-ink-3">1080×1440</span>
          {ipProfile ? <span className="truncate text-xs text-ink-2">{ipProfile.name}</span> : null}
        </div>
        {overflowCount > 0 ? (
          <Badge tone="warn">{overflowCount} 处文字溢出</Badge>
        ) : (
          <Badge tone="success">文字已适配</Badge>
        )}
      </header>

      <div className="proof-surface flex items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-[460px]">
          <canvas
            ref={canvasRef}
            width={CONTENT_PAGE_WIDTH}
            height={CONTENT_PAGE_HEIGHT}
            className="h-auto w-full bg-canvas-paper shadow-paper"
            aria-label={`第 ${page.order + 1} 页成页预览`}
          />
        </div>
      </div>

      <p className="text-xs leading-5 text-ink-3">
        {missingCount > 0
          ? `${missingCount} 格还没有已选图片，预览显示占位；导出前请先选图。`
          : failedImages > 0
            ? '部分图片加载失败，请更换候选图或检查远端地址。'
            : '预览与导出的 PNG 使用同一套坐标和字体；文字超出文本框时会在 QA 中标记。'}
      </p>
    </section>
  )
}
