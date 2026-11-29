import {
  cleanXhsNoteTitle,
  extractXhsNoteId,
  filterXhsNoteImages,
  isXhsNoteHost,
  type XhsNote,
} from '../../src/lib/xhs'
import { XhsImportError } from './errors'
import type { EgoRawResult } from './ego-script'

export function pickImages(raw: EgoRawResult): XhsNote['images'] {
  const stateImages = filterXhsNoteImages(raw.stateImages)
  if (stateImages.length > 0) return stateImages
  const detailImages = filterXhsNoteImages(raw.detailImages)
  if (detailImages.length > 0) return detailImages
  return filterXhsNoteImages(raw.pageImages)
}

export function toNote(raw: EgoRawResult, shareUrl: string): { note: XhsNote; warning?: string } {
  let finalUrl = shareUrl
  if (raw.finalUrl) {
    let parsed: URL
    try {
      parsed = new URL(raw.finalUrl)
    } catch {
      throw new XhsImportError('not_xhs_link', '链接没有跳转到有效的小红书笔记页。', 400)
    }
    if (!isXhsNoteHost(parsed.hostname)) {
      throw new XhsImportError('not_xhs_link', '链接没有跳转到小红书笔记页。', 400)
    }
    finalUrl = parsed.toString()
  }

  const images = pickImages(raw)
  if (images.length === 0) {
    if (raw.loginRequired) {
      throw new XhsImportError(
        'login_required',
        '小红书要求登录或验证。请先在 ego 浏览器中打开小红书完成登录/验证，再回来重试。',
        502,
      )
    }
    if (raw.noteType === 'video') {
      throw new XhsImportError('no_images', '这是视频笔记，暂不支持提取视频图片。', 502)
    }
    throw new XhsImportError(
      'no_images',
      '没有从笔记中找到图片。可能是视频笔记、链接已失效，或需要登录。',
      502,
    )
  }

  const note: XhsNote = {
    id: raw.noteId || extractXhsNoteId(finalUrl) || extractXhsNoteId(shareUrl) || '',
    title: cleanXhsNoteTitle(raw.title),
    author: raw.author.trim(),
    desc: raw.desc.trim(),
    url: finalUrl,
    images,
  }
  const warning = raw.stateFound ? undefined : '未读取到笔记结构，已从页面图片中提取，可能不完整'
  return { note, warning }
}
