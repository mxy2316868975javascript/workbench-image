import { Download, Maximize2 } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useStore } from 'zustand'
import { useImageViewer } from '@/components/image-viewer'
import { Badge, Button } from '@/components/ui'
import { type ComicPageDraft, type TitleFontConfig, titleFontFamily } from '@/lib/comic'
import { loadImage } from '@/lib/image-data'
import { useAppStore } from '@/store/appStore'
import { candidateSession, canExportPage, getSlot, type PanelSlot } from '../candidateSession'
import { formatComicFilename, PAGE_HEIGHT, PAGE_WIDTH, renderComicPage } from '../render'
import { useComicImage } from '../useComicImage'

interface PageCanvasProps {
  projectId: string
  page: ComicPageDraft
  pageIndex: number
  pageTitle: string
  titleFont: TitleFontConfig
  onConfirmTrial: (slot: PanelSlot, url: string, imageId: string | null) => Promise<boolean>
}

function usePanelImage(source: string | null) {
  const [result, setResult] = useState<{ source: string; image: HTMLImageElement | null } | null>(null)
  useEffect(() => {
    if (!source) {
      setResult(null)
      return
    }
    let cancelled = false
    loadImage(source).then(
      (image) => {
        if (!cancelled) setResult({ source, image })
      },
      () => {
        if (!cancelled) setResult({ source, image: null })
      },
    )
    return () => {
      cancelled = true
    }
  }, [source])
  // 新地址提交的同一帧就丢弃旧结果，不等异步 effect 清空缓存。
  return result?.source === source ? result : null
}

export function PageCanvas({ projectId, page, pageIndex, pageTitle, titleFont, onConfirmTrial }: PageCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const pushToast = useAppStore((state) => state.pushToast)
  const viewer = useImageViewer()
  const pageKey = `${projectId}:${page.id}`
  const firstSlot = useStore(candidateSession, (state) => getSlot(state, pageKey, 0))
  const secondSlot = useStore(candidateSession, (state) => getSlot(state, pageKey, 1))
  const firstTrial = firstSlot.trial
  const secondTrial = secondSlot.trial
  const firstStored = useComicImage(page.panels[0].selectedImageId)
  const secondStored = useComicImage(page.panels[1].selectedImageId)
  const firstSelected = firstStored ?? page.panels[0].selectedImage
  const secondSelected = secondStored ?? page.panels[1].selectedImage
  const firstSource = firstTrial ?? firstSelected
  const secondSource = secondTrial ?? secondSelected
  const first = usePanelImage(firstSource)
  const second = usePanelImage(secondSource)
  const hasTrial = Boolean(firstTrial || secondTrial)
  const imageError = first?.image === null || second?.image === null
  const titles = `${page.panels[0].title}\n${page.panels[1].title}`
  const fontFamily = titleFontFamily(titleFont)
  const { family, customDataUrl, customFamily } = titleFont
  const [customReady, setCustomReady] = useState<{ data: string; family: string } | null>(null)
  const [loadedFont, setLoadedFont] = useState<{ titles: string; family: string; data: string | null } | null>(null)
  const custom = family === 'custom' && customDataUrl && customFamily
  const faceReady = !custom || (customReady?.data === customDataUrl && customReady.family === customFamily)
  const fontReady =
    faceReady && loadedFont?.titles === titles && loadedFont.family === fontFamily && loadedFont.data === customDataUrl

  useEffect(() => {
    if (family !== 'custom' || !customDataUrl || !customFamily) return
    let cancelled = false
    let registered: FontFace | null = null
    void (async () => {
      try {
        const face = await new FontFace(customFamily, `url("${customDataUrl}")`).load()
        if (cancelled) return
        document.fonts.add(face)
        registered = face
      } catch {
        /* 自定义字体不可用时使用回退字体。 */
      }
      if (!cancelled) setCustomReady({ data: customDataUrl, family: customFamily })
    })()
    return () => {
      cancelled = true
      if (registered) document.fonts.delete(registered)
    }
  }, [family, customDataUrl, customFamily])

  useEffect(() => {
    if (!faceReady) return
    let cancelled = false
    void (async () => {
      try {
        await document.fonts.load(`76px "${fontFamily}"`, titles)
      } catch {
        /* 使用回退字体。 */
      }
      if (!cancelled) setLoadedFont({ titles, family: fontFamily, data: customDataUrl })
    })()
    return () => {
      cancelled = true
    }
  }, [titles, fontFamily, faceReady, customDataUrl])

  const firstImage = first?.image ?? null
  const secondImage = second?.image ?? null
  useLayoutEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    renderComicPage(canvas, page, { first: firstImage, second: secondImage }, fontReady ? fontFamily : 'sans-serif')
  }, [page, firstImage, secondImage, fontReady, fontFamily])

  const canExport = canExportPage({
    selected: [firstSelected, secondSelected],
    loaded: [first?.image ? first.source : null, second?.image ? second.source : null],
    trials: [firstTrial, secondTrial],
    fontReady,
  })
  // 全屏查看器也能下载当前视图，只对可导出的成页开放；候选图仍可单独放大。
  const canInspect = canExport
  const handleExport = () => {
    const canvas = canvasRef.current
    if (!canvas || !canExport) return
    try {
      canvas.toBlob((blob) => {
        if (!blob) {
          pushToast('error', '导出失败：画布未生成 PNG')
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
  const handlePreviewPage = () => {
    const canvas = canvasRef.current
    if (!canvas || !canInspect) return
    try {
      viewer.open(
        [
          {
            id: `comic-page-${pageKey}`,
            src: canvas.toDataURL('image/png'),
            title: `第 ${pageIndex + 1} 页${pageTitle ? ` · ${pageTitle}` : ''}${hasTrial ? ' · 试排' : ''}`,
            alt: '漫画页预览',
            width: PAGE_WIDTH,
            height: PAGE_HEIGHT,
            downloadName: formatComicFilename(new Date(), pageIndex + 1),
          },
        ],
        0,
        { allowDownload: canExport, allowShare: canExport, allowCopy: canExport },
      )
    } catch {
      pushToast('error', '页面预览失败：远端图片不允许跨域导出')
    }
  }

  return (
    <section className="flex min-w-0 flex-col gap-4 rounded-2xl border border-line bg-panel p-4">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <h2 className="text-sm font-semibold text-ink">成片看片台</h2>
          <Badge tone={hasTrial ? 'warn' : canExport ? 'success' : 'muted'}>
            P{pageIndex + 1}
            {hasTrial ? ' · 试排中' : ''}
          </Badge>
          {pageTitle ? <span className="min-w-0 break-words text-xs text-ink-2">{pageTitle}</span> : null}
          <span className="hidden font-mono text-[11px] text-ink-3 sm:inline">1080×1440</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            className="min-h-11"
            onClick={handlePreviewPage}
            disabled={!canInspect}
            leftIcon={<Maximize2 className="h-3.5 w-3.5" />}
          >
            全屏检视
          </Button>
          <Button
            size="sm"
            className="min-h-11"
            variant="primary"
            onClick={handleExport}
            disabled={!canExport}
            leftIcon={<Download className="h-3.5 w-3.5" />}
          >
            导出 PNG
          </Button>
        </div>
      </header>
      <div className="proof-surface flex items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-[460px]">
          <canvas
            ref={canvasRef}
            width={PAGE_WIDTH}
            height={PAGE_HEIGHT}
            className="h-auto w-full bg-canvas-paper shadow-paper"
            aria-label={hasTrial ? '漫画页试排，尚未确认' : '漫画页预览'}
          />
        </div>
      </div>
      <div id={`comic-proof-${pageKey}`} tabIndex={-1} className="space-y-2" aria-live="polite">
        {([firstTrial, secondTrial] as const).map((trial, index) => {
          if (!trial) return null
          const slot = index as PanelSlot
          return (
            <div
              key={slot}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-accent/40 bg-accent-soft px-3 py-2"
            >
              <span className="text-xs font-medium text-ink">
                {slot === 0 ? '上格' : '下格'}正在试排第{' '}
                {(slot === 0 ? firstSlot : secondSlot).candidates.indexOf(trial) + 1} 张
              </span>
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  className="min-h-11"
                  onClick={() => candidateSession.getState().cancel(pageKey, slot)}
                >
                  取消
                </Button>
                <Button
                  size="sm"
                  variant="primary"
                  className="min-h-11"
                  disabled={!(slot === 0 ? firstImage : secondImage)}
                  onClick={() => {
                    void (async () => {
                      const storedId = page.panels[slot].selectedImageId
                      const selectedSource = slot === 0 ? firstSelected : secondSelected
                      const imageId =
                        candidateSession.getState().getImageId(pageKey, slot, trial) ??
                        (trial === selectedSource ? storedId : null)
                      const confirmed = await onConfirmTrial(slot, trial, imageId)
                      if (confirmed) candidateSession.getState().cancel(pageKey, slot)
                    })()
                  }}
                >
                  选用这张
                </Button>
              </div>
            </div>
          )
        })}
        {!canExport ? (
          <p className="text-center text-xs text-ink-3">
            {hasTrial
              ? '确认或取消试排后才能导出。'
              : imageError
                ? '图片未载入，无法导出。'
                : !firstSelected || !secondSelected
                  ? '上下两格都确认图片后即可导出完整 PNG。'
                  : '正在准备画布…'}
          </p>
        ) : null}
      </div>
      {imageError ? (
        <p className="rounded-xl border border-danger/35 bg-danger-soft px-3 py-2 text-xs text-danger">
          图片加载失败（远端地址过期或跨域受限），请更换候选或重新生成。
        </p>
      ) : null}
    </section>
  )
}
