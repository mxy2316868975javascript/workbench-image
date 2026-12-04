/** 每日用量聚合：调用次数、图片张数、token 和耗时；不记录提示词正文。 */
import { getDB } from './core'
import type { UsageBucket, UsageDailyRecord } from './types'

export interface UsageEvent {
  date?: string
  model: string
  kind: 'chat' | 'image'
  imageCount?: number
  promptTokens?: number
  completionTokens?: number
  reasoningTokens?: number
  inputTokens?: number
  outputTokens?: number
  elapsedMs?: number
}

export function todayKey(date = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

function emptyBucket(): UsageBucket {
  return {
    calls: 0,
    imageCount: 0,
    chatPromptTokens: 0,
    chatCompletionTokens: 0,
    chatReasoningTokens: 0,
    imageInputTokens: 0,
    imageOutputTokens: 0,
    elapsedMs: 0,
  }
}

function addToBucket(bucket: UsageBucket, event: UsageEvent): UsageBucket {
  return {
    calls: bucket.calls + 1,
    imageCount: bucket.imageCount + (event.imageCount ?? 0),
    chatPromptTokens: bucket.chatPromptTokens + (event.promptTokens ?? 0),
    chatCompletionTokens: bucket.chatCompletionTokens + (event.completionTokens ?? 0),
    chatReasoningTokens: (bucket.chatReasoningTokens ?? 0) + (event.reasoningTokens ?? 0),
    imageInputTokens: bucket.imageInputTokens + (event.inputTokens ?? 0),
    imageOutputTokens: bucket.imageOutputTokens + (event.outputTokens ?? 0),
    elapsedMs: bucket.elapsedMs + (event.elapsedMs ?? 0),
  }
}

export async function recordUsage(event: UsageEvent): Promise<void> {
  const date = event.date ?? todayKey()
  const db = await getDB()
  const tx = db.transaction('usageDaily', 'readwrite')
  const store = tx.objectStore('usageDaily')
  const existing = (await store.get(date)) ?? { ...emptyBucket(), date, byModel: {} }
  const byModel = { ...existing.byModel }
  byModel[event.model] = addToBucket(byModel[event.model] ?? emptyBucket(), event)
  await store.put({ ...addToBucket(existing, event), date, byModel })
  await tx.done
}

export async function getUsage(date = todayKey()): Promise<UsageDailyRecord | null> {
  return (await (await getDB()).get('usageDaily', date)) ?? null
}
