import { dataUrlToBlob } from '@/lib/image-data'

/** 把查看器里的 data URL / object URL / 远程地址 / Blob 统一解析成 Blob。 */
export async function imageSourceToBlob(source: string | Blob, signal?: AbortSignal): Promise<Blob> {
  if (source instanceof Blob) return source
  if (source.startsWith('data:')) return dataUrlToBlob(source)

  const response = await fetch(source, { signal })
  if (!response.ok) throw new Error(`图片请求失败（${response.status}）`)
  return response.blob()
}

/** 剪贴板只接受 PNG，其他格式在本地转一次；跨域图会在这里失败并向上抛。 */
export async function toPngBlob(blob: Blob): Promise<Blob> {
  if (blob.type === 'image/png') return blob

  const bitmap = await createImageBitmap(blob)
  try {
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const context = canvas.getContext('2d')
    if (!context) throw new Error('无法创建图片画布')
    context.drawImage(bitmap, 0, 0)
    const png = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
    if (!png) throw new Error('图片转 PNG 失败')
    return png
  } finally {
    bitmap.close()
  }
}

export function saveBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.rel = 'noopener noreferrer'
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
