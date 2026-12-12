/** 翻译结果解析：纯逻辑，不依赖网络模块，便于单测。 */
import { AppError } from '../errors.ts'
import { extractJson } from '../openai/extract-json.ts'
import type { LinkTranslation } from './types'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function readString(value: unknown, maxLength: number): string {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : ''
}

function readStringArray(value: unknown, maxItems: number): string[] {
  return Array.isArray(value)
    ? value
        .filter((item): item is string => typeof item === 'string')
        .map((item) => item.trim())
        .filter(Boolean)
        .slice(0, maxItems)
    : []
}

/** 解析翻译结果，并按原图 index 补齐缺失的 imageLines。 */
export function parseTranslation(raw: string, expectedIndexes: number[]): LinkTranslation {
  const value = extractJson(raw, '翻译模型')
  const record = isRecord(value) ? value : {}
  const paragraphs = Array.isArray(record.paragraphs)
    ? record.paragraphs
        .filter(isRecord)
        .map((item) => ({ id: readString(item.id, 80), text: readString(item.text, 1_200) }))
        .filter((item) => item.id && item.text)
    : []
  const imageLines: Record<number, string[]> = {}
  if (isRecord(record.imageLines)) {
    for (const [key, lines] of Object.entries(record.imageLines)) {
      const index = Number(key)
      if (!Number.isFinite(index) || !Array.isArray(lines)) continue
      imageLines[index] = lines
        .filter((line): line is string => typeof line === 'string')
        .map((line) => line.trim())
        .filter(Boolean)
        .slice(0, 40)
    }
  }
  for (const index of expectedIndexes) {
    if (!imageLines[index]) imageLines[index] = []
  }
  const title = readString(record.title, 200)
  if (!title) throw new AppError({ kind: 'validation', message: '翻译结果缺少标题' })
  return {
    title,
    paragraphs,
    tags: readStringArray(record.tags, 12),
    summary: readString(record.summary, 1_200),
    insights: readStringArray(record.insights, 8),
    imageLines,
  }
}

export interface TranslationExpectation {
  /** 输入里所有选中段落的 id，翻译结果必须逐段覆盖 */
  paragraphIds: string[]
  /** 每张图输入的文字行数，用于发现模型漏译整张图 */
  lineCounts: Record<number, number>
}

/** 校验翻译是否完整；推理模型输出被 maxTokens 截断时，这里会触发重试。 */
export function assertTranslationComplete(translation: LinkTranslation, expected: TranslationExpectation): void {
  const present = new Set(translation.paragraphs.map((item) => item.id))
  const missing = expected.paragraphIds.filter((id) => !present.has(id))
  if (missing.length > 0) {
    throw new AppError({
      kind: 'validation',
      message: `翻译结果缺少 ${missing.length} 段正文（${missing.slice(0, 3).join('、')}）`,
    })
  }
  const emptyImages = Object.entries(expected.lineCounts)
    .filter(([index, count]) => count > 0 && (translation.imageLines[Number(index)]?.length ?? 0) === 0)
    .map(([index]) => Number(index) + 1)
  if (emptyImages.length > 0) {
    throw new AppError({
      kind: 'validation',
      message: `翻译结果缺少第 ${emptyImages.join('、')} 张图的文字行`,
    })
  }
}
