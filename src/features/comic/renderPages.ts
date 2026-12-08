/** 成页渲染与校验：画布预览、工作流排版节点和导出共用同一套取图/字体逻辑。 */
import type { ComicDraft, ComicPanelDraft, TitleFontConfig } from '@/lib/comic'
import { titleFontFamily } from '@/lib/comic'
import { getComicImage } from '@/lib/db/comicImages'
import { dataUrlToBlob, loadImage } from '@/lib/image-data'
import { renderComicPage } from './render'

export async function panelBlob(panel: ComicPanelDraft): Promise<Blob | null> {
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

export async function loadPanelImage(panel: ComicPanelDraft): Promise<HTMLImageElement | null> {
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

export async function prepareTitleFont(font: TitleFontConfig, text: string): Promise<() => void> {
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

export function canvasToPng(canvas: HTMLCanvasElement): Promise<Uint8Array> {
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

export interface VerifyComicPagesResult {
  missing: string[]
  rendered: number
}

/** 逐页真实渲染并编码一次；不写文件，只验证字体、图片和画布能走通。 */
export async function verifyComicPages(
  draft: ComicDraft,
  titleFont: TitleFontConfig,
  options: { onProgress?: (done: number, total: number) => void } = {},
): Promise<VerifyComicPagesResult> {
  const titles = draft.pages.flatMap((page) => page.panels.map((panel) => panel.title)).join('\n')
  const cleanup = await prepareTitleFont(titleFont, titles)
  const missing: string[] = []
  let rendered = 0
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
      await canvasToPng(canvas)
      rendered += 1
    }
  } finally {
    cleanup()
  }
  options.onProgress?.(draft.pages.length, draft.pages.length)
  return { missing, rendered }
}
