/** 生成耗时估算：按近期同模型/同尺寸的成功任务和并发波次推算。 */
import type { DurationEstimate } from './types'

const FALLBACK_MS = 45_000

function median(values: number[]): number | null {
  if (values.length === 0) return null
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid]
}

function round5(seconds: number): number {
  return Math.max(5, Math.round(seconds / 5) * 5)
}

function formatEstimate(minSec: number, maxSec: number): string {
  if (maxSec < 90) return `约 ${minSec}–${maxSec} 秒`
  const min = Math.max(1, Math.round(minSec / 60))
  const max = Math.max(min + 1, Math.round(maxSec / 60))
  return `约 ${min}–${max} 分钟`
}

export function estimateDuration(
  count: number,
  concurrency: number,
  durations: number[] = [],
): DurationEstimate {
  const perImage = median(durations.filter((n) => Number.isFinite(n) && n > 0)) ?? FALLBACK_MS
  const safeCount = Number.isFinite(count) ? Math.min(10, Math.max(1, count)) : 1
  const safeConcurrency = Number.isFinite(concurrency) ? Math.max(1, concurrency) : 1
  const waves = Math.ceil(safeCount / safeConcurrency)
  const baseSec = (waves * perImage) / 1000
  const minSec = round5(baseSec * 0.8)
  const maxSec = Math.max(minSec + 5, round5(baseSec * 1.4))
  return { minSec, maxSec, label: formatEstimate(minSec, maxSec) }
}
