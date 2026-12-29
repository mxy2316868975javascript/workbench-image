/** 来源图通用识别：先判断版式，再按阅读顺序逐字读出全部正文文字。 */

import { ENDPOINTS, isEndpointConfigured } from '../endpoints.ts'
import { AppError, messageOf } from '../errors.ts'
import { extractJson } from '../openai/extract-json.ts'

export type SourceLayout = 'two-panel' | 'single' | 'multi' | 'text' | 'none'

export type SourceBlockRole = 'top' | 'bottom'

export interface SourceTextBlock {
  order: number
  text: string
  role?: SourceBlockRole
}

export interface SourceImageAnalysis {
  imageIndex: number
  layout: SourceLayout
  blocks: SourceTextBlock[]
  confidence: number
}

export interface AnalyzeSourceBatchInput {
  images: string[]
  signal?: AbortSignal
  onProgress?: (done: number, total: number, index: number) => void
}

export interface AnalyzeSourceBatchResult {
  items: SourceImageAnalysis[]
  warnings: string[]
}

const LAYOUTS = new Set<SourceLayout>(['two-panel', 'single', 'multi', 'text', 'none'])

function normalizeLayout(value: unknown): SourceLayout | null {
  if (typeof value !== 'string') return null
  const raw = value.trim().toLowerCase().replace(/_/g, '-')
  if (raw === 'double' || raw === 'double-panel' || raw === 'two-panel' || raw === 'twopanel') return 'two-panel'
  if (raw === 'grid' || raw === 'multi-panel' || raw === 'multipanel') return 'multi'
  if (raw === 'long-text' || raw === 'longtext' || raw === 'screenshot') return 'text'
  if (LAYOUTS.has(raw as SourceLayout)) return raw as SourceLayout
  return null
}

function parseBlocks(value: unknown): SourceTextBlock[] {
  if (!Array.isArray(value)) return []
  const blocks: Array<{ rawOrder: number; block: SourceTextBlock }> = []
  for (const [position, entry] of value.entries()) {
    let text = ''
    let role: SourceBlockRole | undefined
    let rawOrder = position + 1
    if (typeof entry === 'string') {
      text = entry.trim()
    } else if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
      const record = entry as Record<string, unknown>
      text = typeof record.text === 'string' ? record.text.trim() : ''
      if (record.role === 'top' || record.role === 'bottom') role = record.role
      if (typeof record.order === 'number' && Number.isFinite(record.order)) rawOrder = record.order
    }
    if (!text) continue
    blocks.push({ rawOrder, block: { order: 0, text, ...(role ? { role } : {}) } })
  }
  blocks.sort((a, b) => a.rawOrder - b.rawOrder)
  return blocks.map(({ block }, index) => ({ ...block, order: index + 1 }))
}

export function parseSourceAnalysisJson(raw: string, imageIndex = 0): SourceImageAnalysis {
  const data = extractJson(raw, '来源版式与文字识别')
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new AppError({ kind: 'validation', message: '来源识别结果不是 JSON 对象' })
  }
  const record = data as Record<string, unknown>
  if (!('layout' in record) && !('blocks' in record)) {
    throw new AppError({ kind: 'validation', message: '来源识别结果缺少版式或文字块' })
  }
  const blocks = parseBlocks(record.blocks)
  const rawConfidence = typeof record.confidence === 'number' ? record.confidence : 0.8
  const confidence = Number.isFinite(rawConfidence) ? Math.max(0, Math.min(1, rawConfidence)) : 0.8
  if (blocks.length === 0) {
    return { imageIndex, layout: 'none', blocks: [], confidence }
  }

  let layout = normalizeLayout(record.layout)
  if (!layout || layout === 'none') {
    const hasTop = blocks.some((block) => block.role === 'top')
    const hasBottom = blocks.some((block) => block.role === 'bottom')
    layout = hasTop && hasBottom ? 'two-panel' : blocks.length > 1 ? 'multi' : 'single'
  }
  const normalizedBlocks = layout === 'two-panel' ? blocks : blocks.map(({ order, text }) => ({ order, text }))
  return { imageIndex, layout, blocks: normalizedBlocks, confidence }
}

/** 单张来源图：返回版式、按阅读顺序的文本块与置信度。 */
export async function analyzeSourceImage(input: {
  image: string
  imageIndex?: number
  signal?: AbortSignal
}): Promise<SourceImageAnalysis> {
  if (!isEndpointConfigured(ENDPOINTS.text)) {
    throw new AppError({ kind: 'validation', message: '未配置文本模型，无法自动解析并拆解为双格' })
  }
  const { chatJson } = await import('../openai/json.ts')
  const imageIndex = input.imageIndex ?? 0
  const result = await chatJson(
    { baseUrl: ENDPOINTS.text.baseUrl, apiKey: ENDPOINTS.text.apiKey },
    {
      model: ENDPOINTS.text.model,
      messages: [
        { role: 'system', content: '你只输出合法 JSON。逐字提取图片文字，不改写、不总结。' },
        {
          role: 'user',
          content: [
            {
              type: 'text',
              text: `先判断这张图的版式，再按阅读顺序逐字提取图里所有可读的正文文字。
版式只能是：
- "two-panel"：上下两块独立版面（上下双格图文）
- "single"：单一整页或单张图文
- "multi"：三格及以上、九宫格、拼图或多段长图
- "text"：以文字为主的截图
- "none"：没有可读正文文字（纯照片、纯插画、空白）

要求：
- blocks 按从上到下、从左到右的阅读顺序列出全部正文文字，保持原文、原标点，不要改写、不要总结、不要翻译。
- 文字块必须完整：长标题和长句要逐字全部输出，不要按字数截断或省略句子。
- 不要提取作者署名、账号、水印、平台标识、页码、装饰性文字，以及品牌 logo、英文品牌名等非正文标识（例如店名前的 Holiland 等英文 logo；正文中文条目保留）。
- 只有 two-panel 版式需要给每个块标 role："top" 或 "bottom"；其他版式不要标 role。
- 图里没有正文文字时，layout 用 "none"，blocks 为空数组。
- confidence 为 0 到 1 的识别置信度。
只输出 JSON：
{"layout":"two-panel|single|multi|text|none","blocks":[{"order":1,"role":"top","text":"..."}],"confidence":0.9}`,
            },
            { type: 'image_url', image_url: { url: input.image, detail: 'high' } },
          ],
        },
      ],
      temperature: 0.1,
      stream: true,
      extra: { thinking: { type: 'disabled' } },
    },
    {
      baseMaxTokens: 2000,
      maxMaxTokens: 4000,
      retryPrompt:
        '上次输出无法解析。请只输出 JSON：{"layout":"two-panel|single|multi|text|none","blocks":[{"order":1,"role":"top","text":"..."}],"confidence":0.9}，不要代码块，不要解释。',
      signal: input.signal,
      logLabel: '来源版式与文字识别',
      connectTimeoutMs: 60_000,
      idleTimeoutMs: 180_000,
      parse: (raw) => parseSourceAnalysisJson(raw, imageIndex),
    },
  )
  return result.data
}

/** 逐张识别；单张失败只记 warning，不打断整批。 */
export async function analyzeSourceImages(input: AnalyzeSourceBatchInput): Promise<AnalyzeSourceBatchResult> {
  const total = input.images.length
  const items: SourceImageAnalysis[] = input.images.map((_, index) => ({
    imageIndex: index,
    layout: 'none',
    blocks: [],
    confidence: 0,
  }))
  const warnings: string[] = []

  for (let index = 0; index < total; index += 1) {
    if (input.signal?.aborted) {
      throw new AppError({ kind: 'aborted', message: '已停止识别来源文字' })
    }
    const image = input.images[index]
    if (!image) {
      warnings.push(`第 ${index + 1} 张原图不可用，已跳过`)
      input.onProgress?.(index + 1, total, index)
      continue
    }
    try {
      items[index] = await analyzeSourceImage({ image, imageIndex: index, signal: input.signal })
    } catch (error) {
      if (input.signal?.aborted) throw error
      warnings.push(`第 ${index + 1} 张文字识别失败：${messageOf(error)}`)
    }
    input.onProgress?.(index + 1, total, index)
  }

  return { items, warnings }
}
