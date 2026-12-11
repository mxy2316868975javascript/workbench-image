/** 过滤 OCR 文本里的作者署名、账号和水印行，避免它们被画进生成图。 */

const AUTHOR_LINE_PATTERNS = [
  /^(?:原创)?作者\s*[：:]\s*\S+/,
  /^原作者\s*[：:]\s*\S+/,
  /^(?:图\s*\/\s*文|图文)\s*[：:]\s*\S+/,
  /^原创\s*[：:]\s*\S+/,
  /^by\s+@?\S+/i,
  /^@[\w.\-\u4e00-\u9fa5]+$/,
  /^小红书\s*(?:号|@|：|:)\s*\S+/,
  /^抖音\s*(?:号|@|：|:)\s*\S+/,
  /^(?:来源|出处|转载)\s*[：:]\s*\S+/,
]

function normalize(value: string): string {
  return value.replace(/\s+/g, '').trim()
}

/** 剔除署名行；正文里正常出现作者名不受影响。 */
export function stripAuthorLines(lines: string[], author: string): string[] {
  const authorKey = normalize(author)
  const out: string[] = []
  for (const raw of lines) {
    const line = raw.trim()
    if (!line) continue
    if (AUTHOR_LINE_PATTERNS.some((pattern) => pattern.test(line))) continue
    if (authorKey) {
      const compact = normalize(line)
      if (compact === authorKey) continue
      // 很短的整行里只包含作者名，基本就是署名。
      if (compact.includes(authorKey) && compact.length <= authorKey.length + 12) continue
    }
    out.push(line)
  }
  return out
}
