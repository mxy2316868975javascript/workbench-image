/** 整册导出：逐页从 comicImages 取图、渲染 1080×1440，再打包成 ZIP。 */
import type { ComicDraft, ComicPanelDraft, TitleFontConfig } from '@/lib/comic'
import { titleFontFamily } from '@/lib/comic'
import { getComicImage } from '@/lib/db/comicImages'
import { AppError } from '@/lib/errors'
import { dataUrlToBlob, loadImage } from '@/lib/image-data'
import { buildZip, downloadBlob, type ZipEntry } from '@/lib/zip'
import { checkPublish, type PublishQaResult } from './publishQa'
import { PAGE_HEIGHT, PAGE_WIDTH, renderComicCover, renderComicPage } from './render'

async function panelBlob(panel: ComicPanelDraft): Promise<Blob | null> {
  if (panel.selectedImageId) {
    const record = await getComicImage(panel.selectedImageId)
    if (record) return record.blob
  }
  const source = panel.selectedImage
  if (!source) return null
  if (source.startsWith('data:')) {
    try {
      return dataUrlToBlob(source)
    } catch {
      return null
    }
  }
  try {
    const response = await fetch(source)
    return response.ok ? await response.blob() : null
  } catch {
    return null
  }
}

async function loadPanelImage(panel: ComicPanelDraft): Promise<HTMLImageElement | null> {
  const blob = await panelBlob(panel)
  if (!blob) return null
  const url = URL.createObjectURL(blob)
  try {
    return await loadImage(url)
  } catch {
    return null
  } finally {
    URL.revokeObjectURL(url)
  }
}

async function prepareFont(font: TitleFontConfig, text: string): Promise<() => void> {
  const family = titleFontFamily(font)
  let face: FontFace | null = null
  if (font.family === 'custom' && font.customFamily && font.customDataUrl) {
    try {
      face = await new FontFace(font.customFamily, `url("${font.customDataUrl}")`).load()
      document.fonts.add(face)
    } catch {
      face = null
    }
  }
  try {
    await document.fonts.load(`76px "${family}"`, text)
  } catch {
    /* 回退字体也能导出 */
  }
  return () => {
    if (face) document.fonts.delete(face)
  }
}

function canvasToPng(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error('画布导出失败'))
        return
      }
      blob
        .arrayBuffer()
        .then((buffer) => resolve(new Uint8Array(buffer)))
        .catch(reject)
    }, 'image/png')
  })
}

export interface ExportPagesResult {
  blob: Blob
  missing: string[]
  exported: number
}

export async function exportComicPages(
  draft: ComicDraft,
  titleFont: TitleFontConfig,
  options: { onProgress?: (done: number, total: number) => void } = {},
): Promise<ExportPagesResult> {
  const titles = draft.pages.map((page) => `${page.panels[0].title}\n${page.panels[1].title}`).join('\n')
  const cleanup = await prepareFont(titleFont, titles)
  const entries: ZipEntry[] = []
  const missing: string[] = []

  try {
    for (const [index, page] of draft.pages.entries()) {
      options.onProgress?.(index, draft.pages.length)
      const first = await loadPanelImage(page.panels[0])
      const second = await loadPanelImage(page.panels[1])
      if (!first || !second) {
        missing.push(`P${index + 1}`)
        continue
      }
      const canvas = document.createElement('canvas')
      renderComicPage(canvas, page, { first, second }, titleFontFamily(titleFont))
      const bytes = await canvasToPng(canvas)
      entries.push({ path: `p${String(index + 1).padStart(2, '0')}.png`, data: bytes })
    }
  } finally {
    cleanup()
  }

  const manifest = {
    format: 'workbench-comic-pages',
    version: 1,
    exportedAt: new Date().toISOString(),
    width: PAGE_WIDTH,
    height: PAGE_HEIGHT,
    pages: entries.map((entry) => entry.path),
    missing,
  }
  entries.push({ path: 'manifest.json', data: JSON.stringify(manifest, null, 2) })
  options.onProgress?.(draft.pages.length, draft.pages.length)
  return { blob: buildZip(entries), missing, exported: entries.length - 1 }
}

export async function downloadComicPages(
  draft: ComicDraft,
  titleFont: TitleFontConfig,
  options: { onProgress?: (done: number, total: number) => void } = {},
): Promise<ExportPagesResult> {
  const result = await exportComicPages(draft, titleFont, options)
  if (result.exported > 0) {
    downloadBlob(result.blob, `comic-${new Date().toISOString().slice(0, 10)}.zip`)
  }
  return result
}

function packageFilename(title: string, date = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, '0')
  const slug =
    title
      .trim()
      .replace(/[\\/:*?"<>|\s]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 30) || 'xhs'
  return `xhs-${slug}-${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}.zip`
}

async function loadCoverImage(id: string | null): Promise<HTMLImageElement | null> {
  if (!id) return null
  const record = await getComicImage(id)
  if (!record) return null
  const url = URL.createObjectURL(record.blob)
  try {
    return await loadImage(url)
  } catch {
    return null
  } finally {
    URL.revokeObjectURL(url)
  }
}

export interface ExportXhsResult {
  blob: Blob
  missing: string[]
  exported: number
  qa: PublishQaResult
}

/** 导出完整小红书发布包：封面 + 内页 + 标题/正文/标签 + 发布清单 + QA。 */
export async function exportXhsPackage(
  draft: ComicDraft,
  titleFont: TitleFontConfig,
  options: { onProgress?: (done: number, total: number) => void; exportedAt?: number } = {},
): Promise<ExportXhsResult> {
  const qa = checkPublish(draft)
  if (qa.blockers.length > 0) {
    throw new AppError({
      kind: 'validation',
      message: `发布检查未通过：${qa.blockers.map((item) => item.label).join('、')}`,
      detail: '请先修复发布页的 QA 问题。',
    })
  }

  const total = draft.pages.length + 1
  const titles = [draft.publish.title, ...draft.pages.flatMap((page) => page.panels.map((panel) => panel.title))].join(
    '\n',
  )
  const cleanup = await prepareFont(titleFont, titles)
  const entries: ZipEntry[] = []
  const missing: string[] = []

  try {
    const cover = await loadCoverImage(draft.publish.coverImageId)
    if (!cover) {
      throw new AppError({ kind: 'validation', message: '封面图片缺失，请重新生成封面' })
    }
    const coverCanvas = document.createElement('canvas')
    renderComicCover(coverCanvas, cover, draft.publish.title, titleFontFamily(titleFont))
    entries.push({ path: 'cover.png', data: await canvasToPng(coverCanvas) })
    options.onProgress?.(1, total)

    for (const [index, page] of draft.pages.entries()) {
      const first = await loadPanelImage(page.panels[0])
      const second = await loadPanelImage(page.panels[1])
      if (!first || !second) {
        missing.push(`P${index + 1}`)
        options.onProgress?.(index + 2, total)
        continue
      }
      const canvas = document.createElement('canvas')
      renderComicPage(canvas, page, { first, second }, titleFontFamily(titleFont))
      entries.push({ path: `${String(index + 1).padStart(2, '0')}.png`, data: await canvasToPng(canvas) })
      options.onProgress?.(index + 2, total)
    }
  } finally {
    cleanup()
  }

  if (missing.length > 0) {
    throw new AppError({
      kind: 'validation',
      message: `第 ${missing.join('、')} 页缺少图片，不能导出完整发布包`,
    })
  }

  const exportedAt = options.exportedAt ?? Date.now()
  const publish = {
    title: draft.publish.title.trim(),
    caption: draft.publish.caption.trim(),
    tags: draft.publish.tags.map((tag) => tag.trim().replace(/^#+/, '')).filter(Boolean),
    pageCount: draft.pages.length,
    character: draft.cast[0]?.name ?? null,
    createdAt: exportedAt,
  }
  const manifest = {
    format: 'workbench-xhs-package',
    version: 1,
    exportedAt: new Date(exportedAt).toISOString(),
    width: PAGE_WIDTH,
    height: PAGE_HEIGHT,
    cover: 'cover.png',
    pages: entries.filter((entry) => entry.path !== 'cover.png').map((entry) => entry.path),
    missing,
    qa: {
      passed: qa.passed,
      blockers: qa.blockers.map((item) => item.id),
      warnings: qa.warnings.map((item) => item.id),
    },
  }

  entries.push(
    { path: 'title.txt', data: publish.title },
    { path: 'caption.txt', data: publish.caption },
    { path: 'tags.txt', data: publish.tags.map((tag) => `#${tag}`).join('\n') },
    { path: 'publish.json', data: JSON.stringify(publish, null, 2) },
    { path: 'qa.json', data: JSON.stringify(qa, null, 2) },
    { path: 'manifest.json', data: JSON.stringify(manifest, null, 2) },
  )

  return {
    blob: buildZip(entries),
    missing,
    exported: draft.pages.length,
    qa,
  }
}

export async function downloadXhsPackage(
  draft: ComicDraft,
  titleFont: TitleFontConfig,
  options: { onProgress?: (done: number, total: number) => void } = {},
): Promise<ExportXhsResult> {
  const result = await exportXhsPackage(draft, titleFont, options)
  downloadBlob(result.blob, packageFilename(draft.publish.title))
  return result
}
