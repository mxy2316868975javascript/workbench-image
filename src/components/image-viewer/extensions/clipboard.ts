import type { ViewerI18n, ViewerImage } from '../types'
import type { ViewerNotify } from './download'
import { imageSourceToBlob, toPngBlob } from './source'

export async function copyViewerImage(image: ViewerImage, i18n: ViewerI18n, notify: ViewerNotify): Promise<boolean> {
  if (typeof navigator.clipboard?.write !== 'function' || typeof ClipboardItem === 'undefined') {
    notify('error', i18n.copyFailed)
    return false
  }

  try {
    const png = await toPngBlob(await imageSourceToBlob(image.src))
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })])
    notify('success', i18n.copySuccess)
    return true
  } catch {
    notify('error', i18n.copyFailed)
    return false
  }
}
