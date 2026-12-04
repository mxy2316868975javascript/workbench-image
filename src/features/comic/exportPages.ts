/** 整册导出：逐页从 comicImages 取图、渲染 1080×1440，再打包成 ZIP。 */
import type { ComicDraft, ComicPanelDraft, TitleFontConfig } from '@/lib/comic'
import { titleFontFamily } from '@/lib/comic'
import { getComicImage } from '@/lib/db/comicImages'
import { dataUrlToBlob, loadImage } from '@/lib/image-data'
import { buildZip, downloadBlob, type ZipEntry } from '@/lib/zip'
import { PAGE_HEIGHT, PAGE_WIDTH, renderComicPage } from './render'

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
