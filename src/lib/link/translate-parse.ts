/** 翻译结果解析：纯逻辑，不依赖网络模块，便于单测。 */
import { AppError } from '../errors.ts'
import { extractJson } from '../openai/extract-json.ts'
import { scrubAuthorText } from './author-filter.ts'
import { extractHashtags, mergeXhsTags, splitTitleAndTags, stripHashtags, XHS_PUBLISH_SPEC } from './publish-spec.ts'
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
export function parseTranslation(raw: string, expectedIndexes: number[], authorTerms: string[] = []): LinkTranslation {
  const value = extractJson(raw, '翻译模型')
  const record = isRecord(value) ? value : {}
  const scrub = (text: string) => scrubAuthorText(text, authorTerms)
  const rawParagraphs = Array.isArray(record.paragraphs)
    ? record.paragraphs
        .filter(isRecord)
        .map((item) => ({ id: readString(item.id, 80), text: readString(item.text, 1_200) }))
        .filter((item) => item.id && item.text)
    : []
  const paragraphs = rawParagraphs
    .map((item) => ({ ...item, text: scrub(stripHashtags(item.text)) }))
    .filter((item) => item.text)
  const imageLines: Record<number, string[]> = {}
  if (isRecord(record.imageLines)) {
    for (const [key, lines] of Object.entries(record.imageLines)) {
      const index = Number(key)
      if (!Number.isFinite(index) || !Array.isArray(lines)) continue
      imageLines[index] = lines
        .filter((line): line is string => typeof line === 'string')
        .map((line) => scrub(line.trim()))
        .filter(Boolean)
        .slice(0, 40)
    }
  }
  for (const index of expectedIndexes) {
    if (!imageLines[index]) imageLines[index] = []
  }
  const imageIllustrations: Record<number, string> = {}
  if (isRecord(record.imageIllustrations)) {
    for (const [key, value] of Object.entries(record.imageIllustrations)) {
      const index = Number(key)
      if (!Number.isFinite(index)) continue
      const text = scrub(readString(value, 600))
      if (text) imageIllustrations[index] = text
    }
  }
  const rawTitle = readString(record.title, 200)
  const titleSplit = splitTitleAndTags(rawTitle)
  const title = scrub(titleSplit.title)
  if (!title) throw new AppError({ kind: 'validation', message: '翻译结果缺少标题' })
  if (Array.from(title).length > XHS_PUBLISH_SPEC.titleMax) {
    throw new AppError({
      kind: 'validation',
      message: `英文标题超过 ${XHS_PUBLISH_SPEC.titleMax} 字，请缩短标题后重试`,
    })
  }
  const tags = mergeXhsTags(
    readStringArray(record.tags, 12).map(scrub),
    titleSplit.tags,
    rawParagraphs.flatMap((item) => extractHashtags(item.text)),
  ).tags
  return {
    title,
    paragraphs,
    tags,
    summary: scrub(readString(record.summary, 1_200)),
    insights: readStringArray(record.insights, 8).map(scrub).filter(Boolean),
    imageLines,
    imageIllustrations,
  }
}

export interface TranslationExpectation {
  /** 输入里所有选中段落的 id，翻译结果必须逐段覆盖 */
  paragraphIds: string[]
  /** 每张图输入的文字行数；翻译结果必须逐行对应 */
  lineCounts: Record<number, number>
  /** 原图有画面描述的 index，翻译结果必须有英文描述 */
  illustrationIndexes?: number[]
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
  const wrongLines = Object.entries(expected.lineCounts)
    .filter(([index, count]) => (translation.imageLines[Number(index)]?.length ?? 0) !== count)
    .map(([index]) => Number(index) + 1)
  if (wrongLines.length > 0) {
    throw new AppError({
      kind: 'validation',
      message: `翻译结果与第 ${wrongLines.join('、')} 张图的文字行数不一致`,
    })
  }
  const missingIllustrations = (expected.illustrationIndexes ?? []).filter(
    (index) => !translation.imageIllustrations[index]?.trim(),
  )
  if (missingIllustrations.length > 0) {
    throw new AppError({
      kind: 'validation',
      message: `翻译结果缺少第 ${missingIllustrations.map((index) => index + 1).join('、')} 张图的画面描述`,
    })
  }
}
