/** 轻量 Markdown 解析：只支持交付正文用到的标题、列表、段落和加粗，不渲染原始 HTML。 */

export interface MarkdownInline {
  text: string
  bold: boolean
}

export type MarkdownBlock =
  | { type: 'heading'; level: number; spans: MarkdownInline[] }
  | { type: 'list'; ordered: boolean; items: MarkdownInline[][] }
  | { type: 'paragraph'; spans: MarkdownInline[] }

export function parseInlineMarkdown(text: string): MarkdownInline[] {
  if (!text) return []
  const spans: MarkdownInline[] = []
  const pattern = /\*\*([^*]+)\*\*/g
  let last = 0
  for (const match of text.matchAll(pattern)) {
    const index = match.index ?? 0
    if (index > last) spans.push({ text: text.slice(last, index), bold: false })
    spans.push({ text: match[1] ?? '', bold: true })
    last = index + match[0].length
  }
  if (last < text.length) spans.push({ text: text.slice(last), bold: false })
  return spans.length > 0 ? spans : [{ text, bold: false }]
}

const HEADING_PATTERN = /^(#{1,6})\s+(.*)$/
const BULLET_PATTERN = /^\s*[-*+]\s+(.*)$/
const ORDERED_PATTERN = /^\s*\d+[.)]\s+(.*)$/

export function parseMarkdownLite(source: string): MarkdownBlock[] {
  const blocks: MarkdownBlock[] = []
  let paragraphLines: string[] = []
  let list: { ordered: boolean; items: string[] } | null = null

  const flushParagraph = () => {
    const text = paragraphLines.join('\n').trim()
    if (text) blocks.push({ type: 'paragraph', spans: parseInlineMarkdown(text) })
    paragraphLines = []
  }
  const flushList = () => {
    if (list && list.items.length > 0) {
      blocks.push({ type: 'list', ordered: list.ordered, items: list.items.map(parseInlineMarkdown) })
    }
    list = null
  }

  for (const rawLine of source.replace(/\r\n?/g, '\n').split('\n')) {
    const line = rawLine.trimEnd()
    if (!line.trim()) {
      flushParagraph()
      flushList()
      continue
    }
    const heading = line.match(HEADING_PATTERN)
    if (heading) {
      flushParagraph()
      flushList()
      blocks.push({
        type: 'heading',
        level: heading[1]?.length ?? 1,
        spans: parseInlineMarkdown((heading[2] ?? '').trim()),
      })
      continue
    }
    const bullet = line.match(BULLET_PATTERN)
    const ordered = line.match(ORDERED_PATTERN)
    if (bullet || ordered) {
      flushParagraph()
      const isOrdered = Boolean(ordered)
      if (!list || list.ordered !== isOrdered) {
        flushList()
        list = { ordered: isOrdered, items: [] }
      }
      list.items.push((bullet ? (bullet[1] ?? '') : (ordered?.[1] ?? '')).trim())
      continue
    }
    flushList()
    paragraphLines.push(line.trim())
  }
  flushParagraph()
  flushList()
  return blocks
}
