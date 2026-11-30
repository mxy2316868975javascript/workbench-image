import { Download } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Badge, Button } from '@/components/ui'
import type { ComicPageDraft, TitleFontConfig } from '@/lib/comic'
import { titleFontFamily } from '@/lib/comic'
import { loadImage } from '@/lib/image-data'
import { useAppStore } from '@/store/appStore'
import { formatComicFilename, PAGE_HEIGHT, PAGE_WIDTH, renderComicPage } from '../render'

interface PageCanvasProps {
  page: ComicPageDraft
  pageIndex: number
  pageTitle: string
  titleFont: TitleFontConfig
}

interface LoadedImages {
  first: HTMLImageElement | null
  second: HTMLImageElement | null
}

export function PageCanvas({ page, pageIndex, pageTitle, titleFont }: PageCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [images, setImages] = useState<LoadedImages>({ first: null, second: null })
  const [imageError, setImageError] = useState<string | null>(null)
  const [customReady, setCustomReady] = useState(titleFont.family !== 'custom')
  const [fontReady, setFontReady] = useState(false)
  const pushToast = useAppStore((state) => state.pushToast)

  const firstSource = page.panels[0].selectedImage
  const secondSource = page.panels[1].selectedImage
  const titles = `${page.panels[0].title}\n${page.panels[1].title}`
  const fontFamily = titleFontFamily(titleFont)
  const ready = Boolean(firstSource && secondSource)

  useEffect(() => {
    let cancelled = false
    let failed = false
    setImageError(null)

    const load = async (source: string | null) => {
      if (!source) return null
      try {
        return await loadImage(source)
      } catch {
        failed = true
        return null
      }
    }

    Promise.all([load(firstSource), load(secondSource)]).then(([first, second]) => {
      if (cancelled) return
      setImages({ first, second })
      if (failed) {
        setImageError('有图片加载失败，可能是远端地址过期或不允许跨域；重新生成或换用 b64 返回的端点。')
      }
    })

    return () => {
      cancelled = true
    }
  }, [firstSource, secondSource])

  useEffect(() => {
    if (titleFont.family !== 'custom') {
      setCustomReady(true)
      return
    }
    if (!titleFont.customDataUrl || !titleFont.customFamily) {
      setCustomReady(true)
      return
    }

    let cancelled = false
    setCustomReady(false)
    const face = new FontFace(titleFont.customFamily, `url("${titleFont.customDataUrl}")`)
    face
      .load()
      .then(() => {
        if (cancelled) return
        document.fonts.add(face)
        setCustomReady(true)
      })
      .catch(() => {
        if (!cancelled) setCustomReady(true)
      })

    return () => {
      cancelled = true
    }
  }, [titleFont.family, titleFont.customDataUrl, titleFont.customFamily])

  useEffect(() => {
    if (!customReady) return
    let cancelled = false
    setFontReady(false)

    document.fonts
      .load(`76px "${fontFamily}"`, titles)
      .then(() => {
        if (!cancelled) setFontReady(true)
      })
      .catch(() => {
        if (!cancelled) setFontReady(true)
      })
    return () => {
      cancelled = true
    }
  }, [titles, fontFamily, customReady])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !fontReady) return
    renderComicPage(canvas, page, images, fontFamily)
  }, [page, images, fontReady, fontFamily])

  const handleExport = () => {
    const canvas = canvasRef.current
    if (!canvas || !ready || imageError) return

    try {
      canvas.toBlob((blob) => {
        if (!blob) {
          pushToast('error', '导出失败：画布没有生成 PNG')
          return
        }
        const url = URL.createObjectURL(blob)
        const link = document.createElement('a')
        link.href = url
        link.download = formatComicFilename(new Date(), pageIndex + 1)
        link.click()
        window.setTimeout(() => URL.revokeObjectURL(url), 1000)
        pushToast('success', '已导出 1080×1440 PNG')
      }, 'image/png')
    } catch {
      pushToast('error', '远端图片不允许跨域导出，请换用返回 b64 的端点')
    }
  }

  return (
    <section className="space-y-3 rounded-xl border border-line bg-panel p-4">
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-semibold text-ink">页面预览</h2>
            <Badge>
              第 {pageIndex + 1} 页{pageTitle ? ` · ${pageTitle}` : ''}
            </Badge>
          </div>
          <p className="text-[11px] text-ink-3">1080 × 1440 · PNG · 单页导出</p>
        </div>
        <Button
          variant="primary"
          onClick={handleExport}
          disabled={!ready || !fontReady || Boolean(imageError)}
          leftIcon={<Download className="h-4 w-4" />}
        >
          导出 PNG
        </Button>
      </header>

      <div className="mx-auto w-full max-w-[520px]">
        <canvas
          ref={canvasRef}
          width={PAGE_WIDTH}
          height={PAGE_HEIGHT}
          className="h-auto w-full rounded-xl border border-line bg-[#faf6ec] shadow-sm"
          aria-label="漫画页预览"
        />
      </div>

      {!ready ? (
        <p className="rounded-lg border border-line bg-subtle/30 px-3 py-2 text-[11px] text-ink-3">
          两格都选好图后才能导出；现在导出会得到带占位框的页面。
        </p>
      ) : null}

      {imageError ? (
        <p className="rounded-lg border border-line bg-danger-soft px-3 py-2 text-[11px] leading-5 text-danger">
          {imageError}
        </p>
      ) : null}

      <p className="text-[11px] leading-5 text-ink-3">
        标题语法：用 <code className="font-mono">[[ ]]</code> 包住要变橙色的字，回车换行。例：
        <span className="text-ink-2">他会想给你[[买衣服]]</span>
      </p>
    </section>
  )
}
