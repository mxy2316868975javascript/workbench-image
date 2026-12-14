/** 过滤 OCR 文本里的第三方作者署名、账号和水印；署名策略由调用方通过参数传入。 */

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
  /^(?:author|credit|source)\s*[：:]\s*\S+/i,
  /^(?:公众号|视频号|微信)\s*[：:]\s*\S+/,
  /^(?:版权|copyright)\b.*/i,
  /^.{0,16}出品$/,
]

/** 从整段文字里抽出「作者：xxx」「@xxx」这类片段的捕获组。 */
const SIGNATURE_FRAGMENTS = [
  /(?:原创)?作者\s*[：:]\s*(@?[\w.\-\u4e00-\u9fa5]{2,})/g,
  /(?:原作者|图文|来源|出处|转载)\s*[：:]\s*(@?[\w.\-\u4e00-\u9fa5]{2,})/g,
  /(?:小红书|抖音|公众号|视频号)\s*(?:号|@|：|:)\s*(@?[\w.\-\u4e00-\u9fa5]{2,})/g,
  /@([\w.\-\u4e00-\u9fa5]{2,})/g,
]

/** 短行里出现这些词，基本可以判定是署名或水印行。 */
const SIGNATURE_KEYWORDS = [
  '原创作者',
  '原作者',
  '作者：',
  '作者:',
  '小红书号',
  '抖音号',
  '公众号',
  '视频号',
  '版权所有',
  'copyright',
  '出品',
]

function normalize(value: string): string {
  return value.replace(/\s+/g, '').trim()
}

function compact(value: string): string {
  return normalize(value).replace(/^@/, '').toLowerCase()
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function handlesIn(text: string): string[] {
  const found: string[] = []
  for (const fragment of SIGNATURE_FRAGMENTS) {
    for (const match of text.matchAll(new RegExp(fragment.source, 'g'))) {
      const value = (match[1] ?? '').replace(/^@/, '').trim()
      if (value) found.push(value)
    }
  }
  return found
}

/** 一行是否只属于某个允许的署名（账号本身或「作者：账号」）。 */
export function isAllowedHandle(line: string, allowed: string[]): boolean {
  const keys = allowed.map(compact).filter(Boolean)
  if (keys.length === 0) return false
  const value = compact(line)
  if (!value) return false
  return keys.some((key) => value === key || (value.length <= key.length + 8 && value.includes(key)))
}

function looksLikeSignatureLine(line: string): boolean {
  if (AUTHOR_LINE_PATTERNS.some((pattern) => pattern.test(line))) return true
  const compactLine = normalize(line).toLowerCase()
  if (compactLine.length > 24) return false
  return SIGNATURE_KEYWORDS.some((keyword) => compactLine.includes(keyword))
}

/** 收集源笔记里出现的作者名和账号，供后续文本过滤与负面约束使用。 */
export function collectAuthorTerms(input: { author?: string; authorId?: string; texts?: string[] }): string[] {
  const terms = new Set<string>()
  const add = (raw: string) => {
    const value = raw.trim().replace(/^@/, '')
    if (!value || value.length < 2 || value.length > 24) return
    terms.add(value)
  }
  add(input.author ?? '')
  add(input.authorId ?? '')
  for (const text of input.texts ?? []) {
    for (const handle of handlesIn(text)) add(handle)
  }
  return [...terms]
}

/** 剔除署名行；正文里正常出现作者名不受影响。 */
export function stripAuthorLines(lines: string[], author: string, terms: string[] = []): string[] {
  const authorKey = normalize(author)
  const extraKeys = terms.map(compact).filter((key) => key && key !== compact(author))
  const out: string[] = []
  for (const raw of lines) {
    const line = raw.trim()
    if (!line) continue
    if (AUTHOR_LINE_PATTERNS.some((pattern) => pattern.test(line))) continue
    if (authorKey) {
      const value = normalize(line)
      if (value === authorKey) continue
      // 很短的整行里只包含作者名，基本就是署名。
      if (value.includes(authorKey) && value.length <= authorKey.length + 12) continue
    }
    const compactLine = compact(line)
    if (compactLine.length <= 24 && extraKeys.some((key) => compactLine.includes(key))) continue
    out.push(line)
  }
  return out
}

/** 清洗整段文案：去掉行内夹带的「作者：xxx」「@xxx」「小红书号：xxx」。 */
export function scrubAuthorText(text: string, terms: string[]): string {
  if (!text.trim()) return ''
  let out = text
  for (const term of terms) {
    const escaped = escapeRegExp(term)
    out = out
      .replace(new RegExp(`(?:原创)?作者\\s*[：:]\\s*@?${escaped}`, 'g'), '')
      .replace(new RegExp(`(?:原作者|来源|出处|转载)\\s*[：:]\\s*@?${escaped}`, 'g'), '')
      .replace(new RegExp(`(?:小红书|抖音|公众号|视频号)\\s*(?:号|@|：|:)\\s*@?${escaped}`, 'g'), '')
      .replace(new RegExp(`@${escaped}`, 'g'), '')
      .replace(new RegExp(`\\s*${escaped}\\s*(?:出品|原创)`, 'g'), '')
  }
  out = out
    // 没有收进词表的署名也按通用形态兜底清掉。
    .replace(/(?:原创)?作者\s*[：:]\s*@?[\w.\-\u4e00-\u9fa5]{2,}/g, '')
    .replace(/@[\w.\-\u4e00-\u9fa5]{2,}/g, '')
    .replace(/(?:小红书|抖音|公众号|视频号)\s*(?:号|：|:)\s*[\w.\-\u4e00-\u9fa5]{2,}/g, '')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\s+([，。！？、；：])/g, '$1')
    .trim()
  return out
}

/**
 * 找出一行里的第三方署名：允许的署名（signature）放行；
 * 其余带「作者/来源/版权/出品」标签的行，或含未授权 @账号、已知第三方作者名的短行都算命中。
 */
export function findForeignAuthorHits(lines: string[], allowed: string[], foreignTerms: string[] = []): string[] {
  const hits: string[] = []
  const allowedKeys = allowed.map(compact).filter(Boolean)
  const foreignKeys = foreignTerms.map(compact).filter((key) => key && !allowedKeys.includes(key))
  for (const raw of lines) {
    const line = raw.trim()
    if (!line) continue
    const handles = handlesIn(line)
    if (handles.length > 0) {
      if (handles.some((handle) => !isAllowedHandle(handle, allowed))) hits.push(line)
      continue
    }
    if (looksLikeSignatureLine(line)) {
      hits.push(line)
      continue
    }
    const compactLine = compact(line)
    if (compactLine.length <= 24 && foreignKeys.some((key) => compactLine.includes(key))) hits.push(line)
  }
  return [...new Set(hits)]
}
