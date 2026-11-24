/** 图片查看器的纯逻辑工具：索引循环、缩放边界、扩展名推断。 */

export const MIN_SCALE = 0.2
export const MAX_SCALE = 5

/** 在 [0, count) 内循环移动索引；count 为 0 时返回 0 */
export function wrapIndex(index: number, delta: number, count: number): number {
  if (count <= 0) return 0
  return (((index + delta) % count) + count) % count
}

/** 把缩放比例限制在允许区间内 */
export function clampScale(scale: number): number {
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale))
}

/** 滚轮缩放：向上放大 15%，向下缩小 13% */
export function wheelScale(scale: number, deltaY: number): number {
  return clampScale(scale * (deltaY < 0 ? 1.15 : 0.87))
}

/** 从 MIME 推断下载扩展名；jpeg 归一为 jpg，异常值回退 png */
export function extensionOf(mime: string | undefined, fallback = 'png'): string {
  const sub = mime?.split('/')[1]?.toLowerCase().trim()
  if (!sub) return fallback
  const normalized = sub === 'jpeg' ? 'jpg' : sub.split('+')[0]
  return /^[a-z0-9]+$/.test(normalized) ? normalized : fallback
}
