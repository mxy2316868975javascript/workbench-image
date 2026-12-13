/** 文案清洗与分页：只做断句和排版，不改写原文。 */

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
