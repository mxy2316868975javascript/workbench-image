/**
 * 图片生成超时：部分中转/模型只返回最终 JSON，120 秒内的“无新数据”是正常的。
 * 默认给 5 分钟；慢模型可以通过 .env 覆盖，单位毫秒，最小 30 秒。
 */

function readTimeout(value: string | undefined, fallback: number): number {
  const parsed = Number(value)
  return Number.isFinite(parsed) && parsed >= 30_000 ? Math.floor(parsed) : fallback
}

export const IMAGE_CONNECT_TIMEOUT_MS = readTimeout(import.meta.env.VITE_IMAGE_CONNECT_TIMEOUT_MS, 180_000)

export const IMAGE_IDLE_TIMEOUT_MS = readTimeout(import.meta.env.VITE_IMAGE_IDLE_TIMEOUT_MS, 300_000)
