import type { ViewerI18n, ViewerImage } from '../types'
import { imageSourceToBlob, saveBlob } from './source'

export type ViewerNotify = (tone: 'success' | 'error', message: string) => void

export async function downloadViewerImage(
  image: ViewerImage,
  filename: string,
  i18n: ViewerI18n,
  notify: ViewerNotify,
): Promise<boolean> {
  try {
    const blob = await imageSourceToBlob(image.src)
    saveBlob(blob, filename)
    notify('success', `已下载「${filename}」`)
    return true
  } catch {
    if (typeof image.src === 'string' && /^https?:/i.test(image.src)) {
      const link = document.createElement('a')
      link.href = image.src
      link.download = filename
      link.target = '_blank'
      link.rel = 'noopener noreferrer'
      link.click()
      notify('error', i18n.downloadFailed)
      return false
    }
    notify('error', i18n.downloadFailed)
    return false
  }
}
