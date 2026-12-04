import { AlertTriangle, Download, FileArchive } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Badge, Button, Modal } from '@/components/ui'
import { CONTENT_PAGE_HEIGHT, CONTENT_PAGE_WIDTH } from '@/lib/content/constants'
import type { ExportPageImage } from '@/lib/content/export/manifest'
import { buildExportPackageZip, exportPackageFilename, exportPackagePaths } from '@/lib/content/export/package'
import { blocksExport, exportBlockers } from '@/lib/content/qa/checks'
import { renderContentPageToPng } from '@/lib/content/render/page'
import { resolvePageTextBlocks, seedFromPost } from '@/lib/content/render/template'
import { saveContentPost } from '@/lib/db/contentRepo'
import { saveExportPackage } from '@/lib/db/exportPackages'
import { AppError, messageOf } from '@/lib/errors'
import { loadImage } from '@/lib/image-data'
import { downloadBlob } from '@/lib/zip'
import type { ExportDialogProps } from '../contracts'

interface ExportDone {
  id: string
  files: string[]
}

function fileKind(path: string): string {
  const extension = path.slice(path.lastIndexOf('.') + 1).toUpperCase()
  return extension || 'FILE'
}

function fileTone(path: string) {
  if (path.endsWith('.png')) return 'accent' as const
  if (path.endsWith('.json')) return 'muted' as const
  return 'success' as const
}

/** 导出门：先按模板重渲成页 PNG，再打包文案、manifest 和 QA 记录。 */
export function ExportDialog({ open, post, qa, template, imageUrls, onClose, onExported }: ExportDialogProps) {
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<ExportDone | null>(null)

  const blockers = useMemo(() => exportBlockers(qa), [qa])
  const blocked = blocksExport(qa)
  const pageCount = post.pages.length
  const files = useMemo(() => exportPackagePaths(pageCount), [pageCount])
  const titleMissing = !post.title.trim()
  const canExport = Boolean(qa) && !blocked && !titleMissing && pageCount > 0 && !busy

  const handleExport = async () => {
    if (!qa || !canExport) return
    setBusy(true)
    setError(null)
    setDone(null)
    setProgress('准备字体…')

    try {
      const fontFamily = template.tokens.titleFont.trim() || 'PingFang SC'
      const fontText =
        post.pages
          .flatMap((page) =>
            resolvePageTextBlocks(page, template, seedFromPost(post, page)).map((block) => block.content),
          )
          .filter(Boolean)
          .join('\n') || '内容工作台'
      try {
        await document.fonts.load(`64px "${fontFamily}"`, fontText)
      } catch {
        // 字体未注册时继续用系统回退字体导出。
      }

      const orderedPages = [...post.pages].sort((a, b) => a.order - b.order)
      const images: ExportPageImage[] = []
      const missing: string[] = []

      for (const [index, page] of orderedPages.entries()) {
        setProgress(`正在渲染第 ${index + 1}/${orderedPages.length} 页…`)
        const blocks = resolvePageTextBlocks(page, template, seedFromPost(post, page))
        const pageWithBlocks = { ...page, textBlocks: blocks }
        const renderImages: Record<string, HTMLImageElement | null> = {}

        for (const [panelIndex, panel] of page.panels.entries()) {
          const url = panel.selectedImageId ? imageUrls[panel.selectedImageId] : undefined
          const where = `第 ${index + 1} 页第 ${panelIndex + 1} 格`
          if (!url) {
            missing.push(where)
            continue
          }
          try {
            renderImages[panel.id] = await loadImage(url)
          } catch {
            missing.push(where)
          }
        }
        if (missing.length > 0) break

        const data = await renderContentPageToPng(pageWithBlocks, template, renderImages, fontFamily)
        images.push({
          id: `${page.id}-render`,
          pageId: page.id,
          panelId: null,
          width: CONTENT_PAGE_WIDTH,
          height: CONTENT_PAGE_HEIGHT,
          license: template.license === 'unknown' ? 'unknown' : 'generated',
          data,
        })
      }

      if (missing.length > 0) {
        throw new AppError({
          kind: 'validation',
          message: '还有画面格没有已选图片，不能导出',
          detail: missing.join('、'),
        })
      }

      setProgress('正在打包 ZIP…')
      const { pkg, blob } = buildExportPackageZip({ post, template, qa, images })
      await saveExportPackage(pkg)
      await saveContentPost({ ...post, status: 'exported' })
      downloadBlob(blob, exportPackageFilename())
      setDone({ id: pkg.id, files: exportPackagePaths(orderedPages.length) })
      onExported?.(pkg.id)
    } catch (cause) {
      setError(messageOf(cause))
    } finally {
      setBusy(false)
      setProgress(null)
    }
  }

  return (
    <Modal
      open={open}
      title="导出图文包"
      description="按当前模板重新渲染 1080×1440 PNG，连同文案、manifest 和 QA 记录打包成 ZIP。"
      onClose={onClose}
      closeDisabled={busy}
      widthClassName="max-w-2xl"
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>
            关闭
          </Button>
          <Button
            variant="primary"
            loading={busy}
            disabled={!canExport}
            onClick={handleExport}
            leftIcon={<Download className="h-3.5 w-3.5" />}
          >
            {done ? '再次导出' : '导出 ZIP'}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={canExport ? 'success' : 'danger'}>{canExport ? '可以导出' : '暂不能导出'}</Badge>
          <Badge tone="muted">1080×1440</Badge>
          <Badge tone="muted">{pageCount} 页</Badge>
          {qa ? (
            <Badge tone={qa.status === 'passed' ? 'success' : qa.status === 'failed' ? 'danger' : 'warn'}>
              QA {qa.status}
            </Badge>
          ) : null}
        </div>

        {!qa ? (
          <p className="flex items-start gap-2 rounded-xl border border-warn/35 bg-warn-soft px-3 py-2 text-xs text-warn">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            还没有 QA 记录，请先运行 QA 自动检查。
          </p>
        ) : null}

        {titleMissing ? (
          <p className="flex items-start gap-2 rounded-xl border border-warn/35 bg-warn-soft px-3 py-2 text-xs text-warn">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            标题为空，导出包无法命名。
          </p>
        ) : null}

        {blockers.length > 0 ? (
          <div className="rounded-xl border border-danger/35 bg-danger-soft px-3 py-2 text-xs text-danger">
            <p className="flex items-center gap-2 font-medium">
              <AlertTriangle className="h-3.5 w-3.5" />
              高严重级别问题阻止导出
            </p>
            <ul className="mt-1 list-inside list-disc space-y-0.5">
              {blockers.map((check) => (
                <li key={check.id}>
                  {check.label}
                  {check.detail ? `：${check.detail}` : ''}
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {pageCount === 0 ? (
          <p className="rounded-xl border border-danger/35 bg-danger-soft px-3 py-2 text-xs text-danger">
            这篇文章还没有页面。
          </p>
        ) : null}

        <div>
          <h3 className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-ink">
            <FileArchive className="h-3.5 w-3.5 text-ink-3" />
            包内文件
          </h3>
          <ul className="grid gap-1.5 sm:grid-cols-2">
            {files.map((path) => (
              <li
                key={path}
                className="flex min-w-0 items-center justify-between gap-2 rounded-lg border border-line bg-subtle/50 px-2.5 py-1.5"
              >
                <span className="truncate font-mono text-[11px] text-ink-2" title={path}>
                  {path}
                </span>
                <Badge tone={fileTone(path)}>{fileKind(path)}</Badge>
              </li>
            ))}
          </ul>
        </div>

        {progress ? <p className="text-xs text-ink-2">{progress}</p> : null}

        {error ? (
          <p className="rounded-xl border border-danger/35 bg-danger-soft px-3 py-2 text-xs text-danger">{error}</p>
        ) : null}

        {done ? (
          <div className="rounded-xl border border-success/35 bg-success-soft px-3 py-2 text-xs text-success">
            <p className="font-medium">导出完成，已开始下载。</p>
            <p className="mt-1 font-mono text-[11px]">packageId: {done.id}</p>
            <p className="mt-0.5 text-[11px]">共 {done.files.length} 个文件。</p>
          </div>
        ) : null}

        <p className="text-[11px] leading-4 text-ink-3">
          导出会按当前文字块和模板重新渲染，不复用预览画布；预览与实际 PNG 的坐标、字体和裁切一致。
        </p>
      </div>
    </Modal>
  )
}
