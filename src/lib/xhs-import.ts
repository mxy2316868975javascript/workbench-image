/**
 * 小红书图片下载：把导入弹窗里的下载循环抽成纯函数。
 * 导入弹窗和「做一篇图文」向导共用，只负责下载，不碰 Store。
 */
import { fetchXhsImageFile } from './xhs-client'
import type { XhsNote } from './xhs'

export interface XhsDownloadFailure {
  url: string
  message: string
}

export interface XhsDownloadResult {
  files: File[]
  failures: XhsDownloadFailure[]
}

export interface DownloadXhsImagesOptions {
  note: XhsNote
  /** 只下载指定图片；缺省为笔记全部图片 */
  urls?: string[]
  signal?: AbortSignal
  onProgress?: (done: number, total: number) => void
}

/** 逐张下载笔记图片；单张失败不中断整组，失败项交给调用方重试 */
export async function downloadXhsImages({
  note,
  urls,
  signal,
  onProgress,
}: DownloadXhsImagesOptions): Promise<XhsDownloadResult> {
  const chosen = urls ? note.images.filter((image) => urls.includes(image.url)) : note.images
  const files: File[] = []
  const failures: XhsDownloadFailure[] = []

  for (let index = 0; index < chosen.length; index++) {
    if (signal?.aborted) break
    try {
      const file = await fetchXhsImageFile(
        chosen[index].url,
        `xhs-${note.id || 'note'}-${index + 1}`,
        signal,
      )
      files.push(file)
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') break
      failures.push({
        url: chosen[index].url,
        message: err instanceof Error ? err.message : String(err),
      })
    }
    onProgress?.(index + 1, chosen.length)
  }

  return { files, failures }
}
