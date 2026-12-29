/** 当前草稿存 localStorage，图片 Blob 复用 linkImages（draftId 加 redraw: 前缀）；历史快照存 redrawProjects。 */

import {
  deleteLinkImagesByDraft,
  deleteLinkImagesByIndexes,
  listLinkImages,
  putLinkImageDataUrl,
} from '../db/linkImages.ts'
import { blobToDataUrl } from '../image-data.ts'

const DRAFT_KEY = 'workbench:redraw:draft:v1'

/** linkImages 槽位约定：source 0..17 是来源图；100..109 是角色参考图；110 是文字生成的参考图；1000 是封面单格；100 是封面成图（sample）。 */
export const REDRAW_SLOT = {
  sourceBase: 0,
  characterBase: 100,
  characterGenerated: 110,
  characterSlots: [100, 101, 102, 110],
  coverPanel: 1000,
  coverComposed: 100,
} as const

export function redrawDraftId(source: { contentId?: string; url?: string } | null): string {
  const contentId = source?.contentId?.trim()
  if (contentId) return `redraw:${contentId}`
  const url = source?.url?.trim()
  if (!url) return 'redraw:scratch'
  let hash = 5381
  for (let index = 0; index < url.length; index += 1) {
    hash = (hash * 33 + url.charCodeAt(index)) >>> 0
  }
  return `redraw:url-${hash.toString(16)}`
}

export function loadRedrawDraft<T>(): T | null {
  try {
    const raw = localStorage.getItem(DRAFT_KEY)
    if (!raw) return null
    return JSON.parse(raw) as T
  } catch {
    return null
  }
}

export function saveRedrawDraft<T>(draft: T): boolean {
  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify(draft))
    return true
  } catch {
    return false
  }
}

export function clearRedrawDraft(): void {
  try {
    localStorage.removeItem(DRAFT_KEY)
  } catch {
    // localStorage 不可用时忽略
  }
}

export async function saveSourceImages(draftId: string, dataUrls: string[]): Promise<void> {
  for (const [index, dataUrl] of dataUrls.entries()) {
    if (!dataUrl.startsWith('data:image/')) continue
    await putLinkImageDataUrl({ draftId, index: REDRAW_SLOT.sourceBase + index, kind: 'source', dataUrl })
  }
}

export async function saveCharacterRefs(draftId: string, dataUrls: string[], generated: boolean): Promise<void> {
  await deleteLinkImagesByIndexes(draftId, REDRAW_SLOT.characterSlots, ['source'])
  const base = generated ? REDRAW_SLOT.characterGenerated : REDRAW_SLOT.characterBase
  for (const [index, dataUrl] of dataUrls.entries()) {
    if (!dataUrl.startsWith('data:image/')) continue
    await putLinkImageDataUrl({ draftId, index: base + index, kind: 'source', dataUrl })
  }
}

export async function savePanelImage(
  draftId: string,
  imageIndex: number,
  panel: 'top' | 'bottom',
  dataUrl: string,
): Promise<void> {
  await putLinkImageDataUrl({
    draftId,
    index: imageIndex * 2 + (panel === 'top' ? 0 : 1),
    kind: 'generated',
    dataUrl,
  })
}

export async function saveComposedImage(draftId: string, imageIndex: number, dataUrl: string): Promise<void> {
  await putLinkImageDataUrl({ draftId, index: imageIndex, kind: 'sample', dataUrl })
}

export async function saveCoverPanel(draftId: string, dataUrl: string): Promise<void> {
  await putLinkImageDataUrl({ draftId, index: REDRAW_SLOT.coverPanel, kind: 'generated', dataUrl })
}

export async function saveCoverComposed(draftId: string, dataUrl: string): Promise<void> {
  await putLinkImageDataUrl({ draftId, index: REDRAW_SLOT.coverComposed, kind: 'sample', dataUrl })
}

export interface RestoredRedrawImages {
  source: Record<number, string>
  character: string[]
  panels: Record<number, string>
  composed: Record<number, string>
  coverPanel?: string
  coverComposed?: string
}

/** 读回当前草稿的全部图片，按槽位还原成 data URL。 */
export async function loadRedrawImages(draftId: string): Promise<RestoredRedrawImages> {
  const rows = await listLinkImages(draftId)
  const source: Record<number, string> = {}
  const panels: Record<number, string> = {}
  const composed: Record<number, string> = {}
  const characterMap = new Map<number, string>()
  let coverPanel: string | undefined
  let coverComposed: string | undefined

  for (const row of rows) {
    try {
      const dataUrl = await blobToDataUrl(row.blob)
      if (row.kind === 'source') {
        if (row.index >= REDRAW_SLOT.characterBase && row.index <= REDRAW_SLOT.characterGenerated) {
          characterMap.set(row.index, dataUrl)
        } else {
          source[row.index - REDRAW_SLOT.sourceBase] = dataUrl
        }
        continue
      }
      if (row.kind === 'generated') {
        if (row.index === REDRAW_SLOT.coverPanel) coverPanel = dataUrl
        else panels[row.index] = dataUrl
        continue
      }
      if (row.kind === 'sample') {
        if (row.index === REDRAW_SLOT.coverComposed) coverComposed = dataUrl
        else composed[row.index] = dataUrl
      }
    } catch (error) {
      console.warn(`[双格重绘] 读取本地图片槽位失败（${row.kind}:${row.index}），已跳过`, error)
    }
  }

  const character = [...characterMap.entries()].sort((a, b) => a[0] - b[0]).map(([, value]) => value)
  return { source, character, panels, composed, coverPanel, coverComposed }
}

export async function clearRedrawImages(draftId: string): Promise<void> {
  await deleteLinkImagesByDraft(draftId)
}

/** 读取 public 下的同源资产并转成 data URL，供生图参考图使用。 */
export async function fetchAssetDataUrl(url: string): Promise<string> {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`资产加载失败：${url}`)
  return blobToDataUrl(await response.blob())
}
