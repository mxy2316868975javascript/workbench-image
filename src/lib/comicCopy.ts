/** 文案清洗与分页：只做断句和排版，不改写原文。 */

export interface CopyPage {
  id: string
  panels: [string, string]
}

export interface SplitCopyResult {
  sentences: string[]
  pages: CopyPage[]
  truncated: boolean
}

export interface CopyCount {
  chars: number
  effectiveChars: number
  sentences: number
  pages: number
  truncated: boolean
  usable: boolean
  warning: string
}

const MAX_LINE_LENGTH = 36

/** 去掉标点、符号和空白后的有效字数，用来判断正文是不是只有 # 或标点。 */
function effectiveLength(text: string): number {
  return text.replace(/[#\s\p{P}\p{S}]/gu, '').length
}

/** 去掉小红书话题、@、链接和多余空白，保留正文和标点。 */
export function cleanXhsCopy(raw: string): string {
  return raw
    .replace(/\r\n?/g, '\n')
    .replace(/#[^#\n]{1,30}\[话题\]#/g, '')
    .replace(/#[^\s#]+/g, '')
    .replace(/#(?=\s|$)/g, '')
    .replace(/@[^\s@]+/g, '')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/[ \t]+/g, ' ')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => effectiveLength(line) > 0)
    .join('\n')
    .trim()
}

function splitLong(value: string): string[] {
  if (value.length <= MAX_LINE_LENGTH) return [value]
  const clauses = value.match(/[^，,、：:]+[，,、：:]?/g) ?? [value]
  const units: string[] = []
  let buffer = ''
  for (const clause of clauses) {
    if (buffer && buffer.length + clause.length > MAX_LINE_LENGTH) {
      units.push(buffer)
      buffer = clause
    } else {
      buffer += clause
    }
  }
  if (buffer.trim()) units.push(buffer.trim())
  return units.filter(Boolean)
}

/** 优先尊重用户换行；否则按句末标点断句。 */
export function splitSentences(copy: string): string[] {
  const normalized = copy.replace(/\r\n?/g, '\n').trim()
  if (!normalized) return []

  const lines = normalized
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
  const chunks = lines.length > 1 && lines.every((line) => line.length <= 60) ? lines : [normalized.replace(/\n+/g, '')]

  const units: string[] = []
  for (const chunk of chunks) {
    const sentences = chunk.match(/[^。！？!?；;]+[。！？!?；;]?/g) ?? []
    for (const raw of sentences) {
      const value = raw.trim()
      if (!value) continue
      units.push(...splitLong(value))
    }
  }
  return units
}

export function splitCopy(copy: string, options: { maxPages?: number; perPage?: number } = {}): SplitCopyResult {
  const maxPages = Math.max(1, options.maxPages ?? 12)
  const perPage = Math.max(1, Math.min(2, options.perPage ?? 2))
  const units = splitSentences(copy)
  const limited = units.slice(0, maxPages * perPage)
  const pages: CopyPage[] = []

  for (let index = 0; index < limited.length; index += perPage) {
    const first = limited[index] ?? ''
    const second = perPage > 1 ? (limited[index + 1] ?? '') : ''
    pages.push({ id: `copy-page-${pages.length + 1}`, panels: [first, second] })
  }

  return {
    sentences: units,
    pages,
    truncated: units.length > limited.length,
  }
}

export function isCopyUsable(copy: string): boolean {
  return effectiveLength(copy) >= 8 && splitSentences(copy).length >= 1
}

export function countCopy(copy: string, maxPages = 12): CopyCount {
  const sentences = splitSentences(copy)
  const effectiveChars = effectiveLength(copy)
  const usable = effectiveChars >= 8 && sentences.length >= 1
  return {
    chars: copy.trim().length,
    effectiveChars,
    sentences: sentences.length,
    pages: Math.min(maxPages, Math.ceil(sentences.length / 2)),
    truncated: sentences.length > maxPages * 2,
    usable,
    warning: usable ? '' : copy.trim() ? '正文太短，可能在图片里；建议提取图片文字或手动粘贴' : '还没有正文',
  }
}
