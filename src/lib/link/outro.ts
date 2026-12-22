/** 固定收尾图：链接拆解交付产物末尾可选追加的静态图片，不参与生图计划。 */
import type { LinkDraft } from './types.ts'

export const OUTRO_IMAGE_PATH = 'outro/dolphin-outro.png'
export const OUTRO_IMAGE_LABEL = '收尾图'
export const OUTRO_DEFAULT_FILE = 'outro.png'
export const OUTRO_IMAGE_MIME = 'image/png'

/** 解析固定收尾图的运行时 URL；纯逻辑单测只断言路径常量。 */
export function outroImageUrl(baseUrl = '/'): string {
  const base = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`
  return `${base}${OUTRO_IMAGE_PATH}`
}

export function outroEnabled(draft: Pick<LinkDraft, 'deliveryConfig'>): boolean {
  return draft.deliveryConfig?.appendOutro === true
}
