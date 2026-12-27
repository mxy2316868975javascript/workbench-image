/** 好物分享生成脚本的纯逻辑：文案校验、JSON 提取、折行、字号缩放与裁切几何。 */

/** 从模型回复里截取第一个 JSON 对象（兼容 ```json 代码块和前后解释文字）。 */
export function extractJsonObject(text) {
  const source = String(text ?? '')
  const start = source.indexOf('{')
  if (start === -1) throw new Error('文案响应里没有 JSON')
  let depth = 0
  let inString = false
  let escaped = false
  for (let i = start; i < source.length; i += 1) {
    const ch = source[i]
    if (inString) {
      if (escaped) {
        escaped = false
        continue
      }
      if (ch === '\\') {
        escaped = true
        continue
      }
      if (ch === '"') inString = false
      continue
    }
    if (ch === '"') {
      inString = true
      continue
    }
    if (ch === '{') depth += 1
    if (ch === '}') {
      depth -= 1
      if (depth === 0) {
        const raw = source.slice(start, i + 1)
        try {
          return JSON.parse(raw)
        } catch (error) {
          throw new Error(`文案 JSON 解析失败：${error instanceof Error ? error.message : String(error)}`)
        }
      }
    }
  }
  throw new Error('文案 JSON 不完整')
}

export function charLength(text) {
  return Array.from(String(text ?? '')).length
}

export function capText(text, max) {
  const chars = Array.from(String(text ?? '').replace(/\s+/g, ' ').trim())
  return chars.slice(0, max).join('')
}

function singleLine(text) {
  return String(text ?? '')
    .replace(/\s+/g, ' ')
    .replace(/[#＃]/g, '')
    .trim()
}

export function normalizeTitle(raw, max = 20) {
  return capText(singleLine(raw), max)
}

export function normalizeParagraphs(raw, maxChars = 1000) {
  const items = Array.isArray(raw) ? raw : String(raw ?? '').split(/\n+/)
  const cleaned = items.map((item) => String(item ?? '').trim()).filter(Boolean)
  if (cleaned.length === 0) return []
  const result = []
  let used = 0
  for (const item of cleaned) {
    const separator = result.length > 0 ? 2 : 0
    const remaining = maxChars - used - separator
    if (remaining <= 0) break
    const chars = Array.from(item)
    result.push(chars.length > remaining ? chars.slice(0, remaining).join('') : item)
    used += separator + Math.min(chars.length, remaining)
  }
  return result
}

export function normalizeTags(raw, max = 10) {
  const items = Array.isArray(raw) ? raw : String(raw ?? '').split(/[\s,，、]+/)
  const seen = new Set()
  const result = []
  for (const item of items) {
    const tag = capText(singleLine(item), 20)
    if (!tag || seen.has(tag)) continue
    seen.add(tag)
    result.push(tag)
    if (result.length >= max) break
  }
  return result
}

/** 基础文案（标题 / 正文段落 / 标签）；brands 为 true 时要求两瓶精华各有一个虚构品牌名。 */
export function normalizeCopyA(raw, { brands = false } = {}) {
  if (!raw || typeof raw !== 'object') throw new Error('文案不是对象')
  const title = normalizeTitle(raw.title)
  const paragraphs = normalizeParagraphs(raw.paragraphs)
  const tags = normalizeTags(raw.tags)
  if (!title) throw new Error('文案缺少标题')
  if (paragraphs.length === 0) throw new Error('文案缺少正文段落')
  if (tags.length === 0) throw new Error('文案缺少标签')
  if (!brands) return { title, paragraphs, tags }
  const brandLeft = capText(singleLine(raw.brandLeft), 6)
  const brandRight = capText(singleLine(raw.brandRight), 6)
  if (!brandLeft) throw new Error('文案缺少左瓶品牌名')
  if (!brandRight) throw new Error('文案缺少右瓶品牌名')
  return { title, paragraphs, tags, brandLeft, brandRight }
}

function normalizeLineList(raw, { maxItems, maxChars, minItems = 1 }) {
  const items = Array.isArray(raw) ? raw : String(raw ?? '').split(/\n+/)
  const result = []
  for (const item of items) {
    const text = String(item ?? '').trim()
    if (!text) {
      // 空字符串用于给卡片分组留空行，保留但不连续堆叠
      if (result.length > 0 && result[result.length - 1] !== '') result.push('')
      continue
    }
    result.push(capText(text, maxChars))
    if (result.length >= maxItems) break
  }
  while (result.length > 0 && result[result.length - 1] === '') result.pop()
  if (result.filter(Boolean).length < minItems) return []
  return result
}

/** 图文卡片版文案：在图 2 / 图 3 卡片里直接排版的字段。 */
export function normalizeCopyB(raw) {
  const base = normalizeCopyA(raw)
  const brand = capText(singleLine(raw.brand), 6)
  if (!brand) throw new Error('文案缺少品牌名')
  const productName = capText(singleLine(raw.productName), 12)
  if (!productName) throw new Error('文案缺少产品名')
  const cardTitle = capText(singleLine(raw.cardTitle), 10)
  if (!cardTitle) throw new Error('文案缺少卡片标题')
  const cardLines = normalizeLineList(raw.cardLines, { maxItems: 18, maxChars: 24, minItems: 3 })
  if (cardLines.length === 0) throw new Error('文案缺少卡片正文行')
  const solidTitle = capText(String(raw.solidTitle ?? ''), 48)
  if (!solidTitle) throw new Error('文案缺少纯色卡片标题')
  const solidParagraphs = normalizeLineList(raw.solidParagraphs, { maxItems: 4, maxChars: 60, minItems: 1 })
  if (solidParagraphs.length === 0) throw new Error('文案缺少纯色卡片正文')
  const solidFooter = normalizeLineList(raw.solidFooter, { maxItems: 2, maxChars: 30, minItems: 1 })
  if (solidFooter.length === 0) throw new Error('文案缺少纯色卡片收尾')
  return { ...base, brand, productName, cardTitle, cardLines, solidTitle, solidParagraphs, solidFooter }
}

/** 按像素宽度逐字折行；measure(text) 返回当前字体下的宽度。 */
export function wrapLines(text, maxWidth, measure) {
  const lines = []
  for (const paragraph of String(text ?? '').split('\n')) {
    if (!paragraph.trim()) {
      lines.push('')
      continue
    }
    let current = ''
    for (const ch of Array.from(paragraph)) {
      const next = current + ch
      if (current && measure(next) > maxWidth) {
        lines.push(current)
        current = ch
      } else {
        current = next
      }
    }
    if (current) lines.push(current)
  }
  return lines
}

/** 在给定宽度内从 maxSize 逐级缩小字号，measure(text, size) 返回对应宽度。 */
export function fitFontSize(text, { maxWidth, maxSize, minSize = 16, measure }) {
  let size = maxSize
  while (size > minSize && measure(text, size) > maxWidth) size -= 1
  return size
}

/** cover 裁切：等比放大到铺满目标画布，返回居中绘制矩形。 */
export function coverRect(srcW, srcH, dstW, dstH) {
  const safeSrcW = Math.max(1, srcW)
  const safeSrcH = Math.max(1, srcH)
  const scale = Math.max(dstW / safeSrcW, dstH / safeSrcH)
  const width = safeSrcW * scale
  const height = safeSrcH * scale
  return { x: (dstW - width) / 2, y: (dstH - height) / 2, width, height }
}
