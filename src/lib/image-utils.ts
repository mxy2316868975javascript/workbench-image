/** 图片工具：缩略图、下载、对象 URL */

const THUMB_MAX = 512

/** 生成缩略 Blob（最长边 512），用于历史列表快速渲染 */
export async function makeThumbBlob(blob: Blob): Promise<Blob | undefined> {
  try {
    const bitmap = await createImageBitmap(blob)
    const scale = Math.min(1, THUMB_MAX / Math.max(bitmap.width, bitmap.height))
    const w = Math.max(1, Math.round(bitmap.width * scale))
    const h = Math.max(1, Math.round(bitmap.height * scale))
    const canvas = new OffscreenCanvas(w, h)
    const ctx = canvas.getContext('2d')
    if (!ctx) return undefined
    ctx.drawImage(bitmap, 0, 0, w, h)
    bitmap.close()
    return await canvas.convertToBlob({ type: 'image/webp', quality: 0.82 })
  } catch {
    return undefined
  }
}

/** 等比缩放并重编码；失败时退回原 Blob */
async function resizeImageBlob(
  blob: Blob,
  maxEdge: number,
  type: string,
  quality: number,
  background?: string,
): Promise<Blob> {
  try {
    const bitmap = await createImageBitmap(blob)
    const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height))
    const w = Math.max(1, Math.round(bitmap.width * scale))
    const h = Math.max(1, Math.round(bitmap.height * scale))
    const canvas = new OffscreenCanvas(w, h)
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      bitmap.close()
      return blob
    }
    if (background) {
      ctx.fillStyle = background
      ctx.fillRect(0, 0, w, h)
    }
    ctx.drawImage(bitmap, 0, 0, w, h)
    bitmap.close()
    return await canvas.convertToBlob({ type, quality })
  } catch {
    return blob
  }
}

/** 反推用的视觉输入：最长边 1536 的 JPEG，控制 data URL 体积 */
export function makeVisionBlob(blob: Blob): Promise<Blob> {
  return resizeImageBlob(blob, 1536, 'image/jpeg', 0.85, '#ffffff')
}

/**
 * 整组反推用的视觉输入：最长边 1024 的 JPEG。
 * 10 张图一次请求时，1024 能显著减少视觉 token 和上游 prefill 时间，风格判断足够。
 */
export function makeGroupVisionBlob(blob: Blob): Promise<Blob> {
  return resizeImageBlob(blob, 1024, 'image/jpeg', 0.8, '#ffffff')
}

/** 反推项目里保存/作为图生图参考的原图：最长边 2048 的 WebP */
export function makeReverseSourceBlob(blob: Blob): Promise<Blob> {
  return resizeImageBlob(blob, 2048, 'image/webp', 0.9)
}

export interface AspectSize {
  width: number
  height: number
}

/**
 * 计算补齐到目标宽高比后的画布尺寸。
 * 只补不裁：1536x1024 → 1820x1024（16:9）。
 */
export function fitAspectSize(width: number, height: number, aspect: number): AspectSize {
  if (!(width > 0) || !(height > 0) || !(aspect > 0)) {
    throw new Error('宽高和宽高比必须是正数')
  }
  const actual = width / height
  if (Math.abs(actual - aspect) < 0.005) return { width, height }
  if (actual < aspect) return { width: Math.round(height * aspect), height }
  return { width, height: Math.round(width / aspect) }
}

export interface PaddedImage {
  blob: Blob
  width: number
  height: number
  padded: boolean
}

/**
 * 纯白补边到目标宽高比，不裁剪任何内容。
 * 小黑 skill 要求 16:9，但当前端点通常只给 3:2；补边只在输出层发生，
 * 最终生图 Prompt 仍然写 16:9。
 */
export async function padToAspect(
  blob: Blob,
  aspect: number,
  background = '#ffffff',
): Promise<PaddedImage> {
  const bitmap = await createImageBitmap(blob)
  const target = fitAspectSize(bitmap.width, bitmap.height, aspect)
  const padded = target.width !== bitmap.width || target.height !== bitmap.height
  if (!padded) {
    const width = bitmap.width
    const height = bitmap.height
    bitmap.close()
    return { blob, width, height, padded: false }
  }
  const canvas = new OffscreenCanvas(target.width, target.height)
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    bitmap.close()
    throw new Error('无法创建画布')
  }
  ctx.fillStyle = background
  ctx.fillRect(0, 0, target.width, target.height)
  const x = Math.round((target.width - bitmap.width) / 2)
  const y = Math.round((target.height - bitmap.height) / 2)
  ctx.drawImage(bitmap, x, y)
  bitmap.close()
  return {
    blob: await canvas.convertToBlob({ type: 'image/png' }),
    width: target.width,
    height: target.height,
    padded: true,
  }
}

/** 交付统一 PNG：webp/jpeg 也转成 PNG；失败时抛错，由调用方决定回退。 */
export async function toPngBlob(blob: Blob): Promise<Blob> {
  if (blob.type === 'image/png') return blob
  const bitmap = await createImageBitmap(blob)
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    bitmap.close()
    throw new Error('无法创建画布')
  }
  ctx.drawImage(bitmap, 0, 0)
  bitmap.close()
  return canvas.convertToBlob({ type: 'image/png' })
}

/** 触发浏览器下载 */
export function downloadBlobAs(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`
  return `${(n / 1024 / 1024).toFixed(2)} MB`
}

export function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms}ms`
  const s = ms / 1000
  if (s < 60) return `${s.toFixed(1)}s`
  const m = Math.floor(s / 60)
  return `${m}m${Math.round(s - m * 60)}s`
}

export function formatTime(t: number): string {
  const d = new Date(t)
  const pad = (x: number, len = 2) => String(x).padStart(len, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}

export function logTime(t: number): string {
  const d = new Date(t)
  const pad = (x: number, len = 2) => String(x).padStart(len, '0')
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}`
}

export function uid(prefix = ''): string {
  return prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 9)
}
