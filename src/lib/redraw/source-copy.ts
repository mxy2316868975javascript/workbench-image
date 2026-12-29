/** 把任意来源图/链接文字统一拆成上下双格文案：双格原样保留，其余自动拆分。 */

import { ENDPOINTS, isEndpointConfigured } from '../endpoints.ts'
import { AppError, messageOf } from '../errors.ts'
import type { LinkSource } from '../link/types.ts'
import { extractJson } from '../openai/extract-json.ts'
import { type RedrawCopyItem, type RedrawCopyOrigin, type RedrawSourceLayout, sourceImageIndexOf } from './draft.ts'
import type { SourceImageAnalysis, SourceLayout } from './ocr.ts'
import { cleanDuplicatedTitlePrefix } from './template.ts'

export const REDRAW_COPY_MAX = 13
export const REDRAW_COPY_TOP_MAX = 22
export const REDRAW_COPY_BOTTOM_MAX = 24
export const REDRAW_COPY_RAW_MAX = 20000

const FALLBACK_BOTTOMS = [
  '把这句话收藏起来，慢慢消化。',
  '记住这一句，在需要的时候翻出来看看。',
  '把这句话转给同样需要的人。',
]

interface PairDraft {
  top: string
  bottom: string
  inferredBottom: boolean
}

export interface ConvertedPair extends PairDraft {
  sourceImageIndex: number | null
}

export interface BuildSourceCopyInput {
  source: LinkSource | null
  analyses: SourceImageAnalysis[]
  signal?: AbortSignal
  /** 图片没有文字时是否允许退回链接标题/正文/标签；单张重识别时关闭 */
  allowLinkText?: boolean
}

export interface BuildSourceCopyResult {
  copy: RedrawCopyItem[]
  warnings: string[]
}

export interface ReplaceSourceCopyResult {
  copy: RedrawCopyItem[]
  /** 未受影响的旧文案 index → 新文案 index */
  indexMap: Map<number, number>
  affectedIndexes: number[]
  insertedIndexes: number[]
}

function chars(text: string): string[] {
  return Array.from(text)
}

export function clipCopyText(value: string, maxChars: number): string {
  const normalized = value.replace(/\s+/g, ' ').trim()
  if (!normalized) return ''
  const list = chars(normalized)
  if (list.length <= maxChars) return normalized
  const clipped = list
    .slice(0, maxChars)
    .join('')
    .replace(/[，,、：:\-—]+$/g, '')
    .trim()
  return clipped || list.slice(0, maxChars).join('').trim()
}

function fallbackBottom(index: number): string {
  return FALLBACK_BOTTOMS[index % FALLBACK_BOTTOMS.length] ?? FALLBACK_BOTTOMS[0] ?? '把这句话收藏起来，慢慢消化。'
}

/** OCR 分块拼接：只在两侧都是 ASCII 字母数字时补空格，避免在中文/数字/标点之间插入多余空格。 */
function joinCopyBlocks(parts: string[]): string {
  let result = ''
  for (const raw of parts) {
    const text = raw.trim()
    if (!text) continue
    if (!result) {
      result = text
      continue
    }
    const previous = result.slice(-1)
    const next = text.slice(0, 1)
    const needSpace = /[A-Za-z0-9]/.test(previous) && /[A-Za-z0-9]/.test(next)
    result += `${needSpace ? ' ' : ''}${text}`
  }
  return result
}

/** 来源文案只做空白/重复编号品牌归一，不按字数截断，保留原文完整句子。 */
export function normalizeCopyText(value: string): string {
  return cleanDuplicatedTitlePrefix(value)
}

function normalizePair(pair: PairDraft, seed: number): PairDraft | null {
  const top = normalizeCopyText(pair.top)
  if (!top) return null
  let inferredBottom = pair.inferredBottom === true
  let bottom = normalizeCopyText(pair.bottom)
  if (!bottom) {
    bottom = normalizeCopyText(fallbackBottom(seed))
    inferredBottom = true
  }
  return { top, bottom, inferredBottom }
}

/** 取上下双格图中已经完整的两格文本；缺任意一格时返回 null，交给自动拆解处理。 */
export function extractTwoPanelPair(analysis: SourceImageAnalysis): PairDraft | null {
  if (analysis.layout !== 'two-panel') return null
  const blocks = [...analysis.blocks].sort((a, b) => a.order - b.order)
  const topBlocks = blocks.filter((block) => block.role === 'top')
  const bottomBlocks = blocks.filter((block) => block.role === 'bottom')
  let top = ''
  let bottom = ''
  if (topBlocks.length > 0 || bottomBlocks.length > 0) {
    top = joinCopyBlocks(topBlocks.map((block) => block.text))
    bottom = joinCopyBlocks(bottomBlocks.map((block) => block.text))
    const unassigned = blocks.filter((block) => !block.role)
    if (unassigned.length > 0) {
      const extra = joinCopyBlocks(unassigned.map((block) => block.text))
      bottom = joinCopyBlocks(bottom ? [bottom, extra] : [extra])
    }
  } else if (blocks.length >= 2) {
    top = blocks[0]?.text ?? ''
    bottom = joinCopyBlocks(blocks.slice(1).map((block) => block.text))
  }
  if (!top.trim() || !bottom.trim()) return null
  return { top, bottom, inferredBottom: false }
}

function splitFragments(text: string): string[] {
  return text
    .split(/\n+/)
    .flatMap((line) => line.split(/(?<=[。！？!?；;])/))
    .map((part) => part.trim())
    .filter(Boolean)
}

/** 模型失败或漏图时的本地兜底拆分。 */
export function fallbackPairsForAnalysis(analysis: SourceImageAnalysis): PairDraft[] {
  const blocks = [...analysis.blocks].sort((a, b) => a.order - b.order)
  const fragments = blocks.flatMap((block) => splitFragments(block.text))
  if (fragments.length === 0) return []
  if (analysis.layout === 'single' || analysis.layout === 'two-panel') {
    const top = normalizeCopyText(fragments[0] ?? '')
    if (!top) return []
    const rest = joinCopyBlocks(fragments.slice(1))
    const rawBottom = normalizeCopyText(rest)
    const bottom = rawBottom || normalizeCopyText(fallbackBottom(0))
    return [{ top, bottom, inferredBottom: !rawBottom }]
  }
  const pairs: PairDraft[] = []
  for (let index = 0; index < fragments.length; index += 2) {
    const top = normalizeCopyText(fragments[index] ?? '')
    if (!top) continue
    const rawBottom = normalizeCopyText(joinCopyBlocks(fragments.slice(index + 1, index + 2)))
    pairs.push({
      top,
      bottom: rawBottom || normalizeCopyText(fallbackBottom(pairs.length)),
      inferredBottom: !rawBottom,
    })
  }
  return pairs
}

function fallbackPairsForText(text: string): PairDraft[] {
  const fragments = splitFragments(text.replace(/#[^\s#]+/g, ' '))
  if (fragments.length === 0) return []
  if (fragments.length === 1) {
    const top = normalizeCopyText(fragments[0] ?? '')
    if (!top) return []
    return [
      {
        top,
        bottom: normalizeCopyText(fallbackBottom(0)),
        inferredBottom: true,
      },
    ]
  }
  const pairs: PairDraft[] = []
  for (let index = 0; index < fragments.length; index += 2) {
    const top = normalizeCopyText(fragments[index] ?? '')
    if (!top) continue
    const rawBottom = normalizeCopyText(joinCopyBlocks(fragments.slice(index + 1, index + 2)))
    pairs.push({
      top,
      bottom: rawBottom || normalizeCopyText(fallbackBottom(pairs.length)),
      inferredBottom: !rawBottom,
    })
  }
  return pairs
}

export function parseConvertedPairsJson(raw: string): ConvertedPair[] {
  const data = extractJson(raw, '双格文案拆解')
  const root = data && typeof data === 'object' && !Array.isArray(data) ? (data as Record<string, unknown>) : null
  const list = Array.isArray(data)
    ? data
    : Array.isArray(root?.pairs)
      ? (root.pairs as unknown[])
      : Array.isArray(root?.items)
        ? (root.items as unknown[])
        : Array.isArray(root?.quotes)
          ? (root.quotes as unknown[])
          : []
  const pairs: ConvertedPair[] = []
  for (const entry of list) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue
    const record = entry as Record<string, unknown>
    const rawSource = record.sourceImageIndex ?? record.sourceImage ?? record.imageIndex
    let sourceImageIndex: number | null = null
    if (typeof rawSource === 'number' && Number.isFinite(rawSource)) sourceImageIndex = Math.trunc(rawSource)
    const top = typeof record.top === 'string' ? record.top.trim() : ''
    const bottom = typeof record.bottom === 'string' ? record.bottom.trim() : ''
    if (!top) continue
    pairs.push({ sourceImageIndex, top, bottom, inferredBottom: record.inferredBottom === true })
  }
  return pairs
}

function buildLinkMetadata(source: LinkSource | null): string {
  if (!source) return ''
  const parts: string[] = []
  const title = source.title.trim()
  if (title) parts.push(`链接标题：${title}`)
  const caption = source.caption.trim()
  if (caption) parts.push(`链接正文：${Array.from(caption).slice(0, 6000).join('')}`)
  const tags = (source.tags ?? []).map((tag) => `#${tag.trim().replace(/^#+/, '')}`).filter((tag) => tag.length > 1)
  if (tags.length > 0) parts.push(`链接标签：${tags.join(' ')}`)
  return parts.join('\n')
}

function buildLinkTextRaw(source: LinkSource | null): string {
  if (!source) return ''
  const parts: string[] = []
  if (source.title.trim()) parts.push(source.title.trim())
  if (source.caption.trim()) parts.push(source.caption.trim())
  const tags = (source.tags ?? []).map((tag) => `#${tag.trim().replace(/^#+/, '')}`).filter((tag) => tag.length > 1)
  if (tags.length > 0) parts.push(tags.join(' '))
  return parts.join('\n').trim()
}

interface ConversionRequest {
  source: LinkSource | null
  analyses: SourceImageAnalysis[]
  linkTextOnly: boolean
  linkText: string
  signal?: AbortSignal
}

function buildConversionPrompt(input: ConversionRequest): { prompt: string; truncated: boolean } {
  const metadata = buildLinkMetadata(input.source)
  let body = ''
  if (input.linkTextOnly) {
    body = `链接文字：\n${input.linkText}`
  } else {
    const blocksText = input.analyses
      .map((analysis) => {
        const lines = [...analysis.blocks]
          .sort((a, b) => a.order - b.order)
          .map((block, index) => `${index + 1}. ${block.text}`)
        return `#${analysis.imageIndex} layout=${analysis.layout}\n${lines.join('\n')}`
      })
      .join('\n\n')
    body = `需要拆解的来源图：\n${blocksText}`
  }
  const sections: string[] = [metadata ? `链接信息：\n${metadata}` : '', body].filter(Boolean)
  const rawText = sections.join('\n\n')
  const list = chars(rawText)
  const truncated = list.length > REDRAW_COPY_RAW_MAX
  const bounded = truncated ? list.slice(0, REDRAW_COPY_RAW_MAX).join('') : rawText
  const sourceRule = input.linkTextOnly
    ? '- 输出中 sourceImageIndex 使用 null。'
    : '- 只能按给出的 sourceImageIndex 输出，每个需要拆解的来源图至少产出 1 组，按来源顺序输出；不要为未给出的来源图编造。'
  const prompt = `你是资深自媒体编辑。请把下面的素材整理成「上格金句 + 下格承接」双格文案组。

规则：
- ${sourceRule}
- 单格、多格、长图内容可以按语义拆成 1 到多组，尽量保留原文全部关键信息和事实，不遗漏、不打乱原顺序。
- top 是上格金句，bottom 是下格承接、解释或行动提示，不能是 top 的重复；必须完整表达原句，不要按字数截断句子或省略关键信息。
- 如果某张来源图只有一句或文字很少：top 直接使用原句，bottom 可以补写一句承接、解释或行动提示，并把 inferredBottom 设为 true。
- 必须忠实原文，禁止编造原文没有的数据、研究、专家或结论。
- 不要输出话题标签、emoji、作者署名；原文是中文就输出中文，是英文就输出英文。
- 只输出 JSON，不要 Markdown 代码块、不要解释：
{"pairs":[{"sourceImageIndex":0,"top":"...","bottom":"...","inferredBottom":false}]}

${bounded}`
  return { prompt, truncated }
}

async function requestConversion(input: ConversionRequest): Promise<{ pairs: ConvertedPair[]; truncated: boolean }> {
  if (!isEndpointConfigured(ENDPOINTS.text)) {
    throw new AppError({ kind: 'validation', message: '未配置文本模型，无法自动解析并拆解为双格' })
  }
  const { chatJson } = await import('../openai/json.ts')
  const { prompt, truncated } = buildConversionPrompt(input)
  const result = await chatJson(
    { baseUrl: ENDPOINTS.text.baseUrl, apiKey: ENDPOINTS.text.apiKey },
    {
      model: ENDPOINTS.text.model,
      messages: [
        { role: 'system', content: '你只输出合法 JSON。忠实原文，不编造事实。' },
        { role: 'user', content: prompt },
      ],
      temperature: 0.35,
      stream: true,
      extra: { thinking: { type: 'disabled' } },
    },
    {
      baseMaxTokens: 3000,
      maxMaxTokens: 6000,
      retryPrompt:
        '上次输出无法解析。请只输出 JSON：{"pairs":[{"sourceImageIndex":0,"top":"...","bottom":"...","inferredBottom":false}]}，不要代码块，字符串用双引号。',
      signal: input.signal,
      logLabel: '双格文案拆解',
      connectTimeoutMs: 60_000,
      idleTimeoutMs: 180_000,
      parse: (raw) => parseConvertedPairsJson(raw),
    },
  )
  return { pairs: result.data, truncated }
}

function layoutOfAnalysis(analysis: SourceImageAnalysis): RedrawSourceLayout {
  switch (analysis.layout) {
    case 'two-panel':
    case 'single':
    case 'multi':
    case 'text':
      return analysis.layout
    default:
      return 'single'
  }
}

function layoutLabel(layout: RedrawSourceLayout | SourceLayout): string {
  switch (layout) {
    case 'two-panel':
      return '上下双格'
    case 'single':
      return '单格'
    case 'multi':
      return '多格/长图'
    case 'text':
      return '文字长图'
    case 'link-text':
      return '链接文字'
    default:
      return '未知版式'
  }
}

interface CopyDraft extends PairDraft {
  sourceImageIndex: number | null
  sourceLayout: RedrawSourceLayout
  origin: RedrawCopyOrigin
}

function finalizeCopyItems(drafts: CopyDraft[], warnings: string[]): RedrawCopyItem[] {
  const seen = new Set<string>()
  const unique: CopyDraft[] = []
  for (const draft of drafts) {
    const key = draft.top.trim()
    if (!key || seen.has(key)) continue
    seen.add(key)
    unique.push(draft)
  }
  if (unique.length > REDRAW_COPY_MAX) {
    warnings.push(`最多保留 ${REDRAW_COPY_MAX} 组双格文案，已截断 ${unique.length - REDRAW_COPY_MAX} 组`)
  }
  return unique.slice(0, REDRAW_COPY_MAX).map((draft, index) => ({
    index,
    top: draft.top,
    bottom: draft.bottom,
    sourceImageIndex: draft.sourceImageIndex,
    sourceLayout: draft.sourceLayout,
    origin: draft.origin,
    inferredBottom: draft.inferredBottom,
  }))
}

function validateConvertedPairs(
  rawPairs: ConvertedPair[],
  convertAnalyses: SourceImageAnalysis[],
  warnings: string[],
): Map<number, PairDraft[]> {
  const allowed = new Set(convertAnalyses.map((analysis) => analysis.imageIndex))
  const byImage = new Map<number, PairDraft[]>()
  let ignored = 0
  for (const pair of rawPairs) {
    let sourceImageIndex = pair.sourceImageIndex
    if (sourceImageIndex === null && allowed.size === 1) {
      const only = convertAnalyses[0]?.imageIndex
      if (typeof only === 'number') sourceImageIndex = only
    }
    if (sourceImageIndex === null || !allowed.has(sourceImageIndex)) {
      ignored += 1
      continue
    }
    const normalized = normalizePair(pair, sourceImageIndex)
    if (!normalized) continue
    const list = byImage.get(sourceImageIndex) ?? []
    list.push(normalized)
    byImage.set(sourceImageIndex, list)
  }
  if (ignored > 0) warnings.push(`已忽略 ${ignored} 组无法对应来源图的双格文案`)
  return byImage
}

export async function buildSourceCopyItems(input: BuildSourceCopyInput): Promise<BuildSourceCopyResult> {
  const warnings: string[] = []
  const analyses = [...input.analyses].sort((a, b) => a.imageIndex - b.imageIndex)
  const hasImageText = analyses.some((analysis) => analysis.blocks.some((block) => block.text.trim()))

  if (!hasImageText) {
    if (input.allowLinkText === false) {
      return { copy: [], warnings: [] }
    }
    for (const analysis of analyses) {
      warnings.push(`第 ${analysis.imageIndex + 1} 张没有可识别文字，已跳过`)
    }
    const linkText = buildLinkTextRaw(input.source)
    if (!linkText.trim()) {
      throw new AppError({ kind: 'validation', message: '链接没有可拆解为双格的文字内容' })
    }
    let pairs: ConvertedPair[] = []
    const request: ConversionRequest = {
      source: input.source,
      analyses: [],
      linkTextOnly: true,
      linkText,
      signal: input.signal,
    }
    try {
      const converted = await requestConversion(request)
      if (converted.truncated) warnings.push(`拆解素材超过 ${REDRAW_COPY_RAW_MAX} 字，已截断超长部分`)
      pairs = converted.pairs.map((pair) => ({ ...pair, sourceImageIndex: null }))
    } catch (error) {
      if (input.signal?.aborted) throw error
      warnings.push(`自动拆解为双格失败，已按链接文字拆分：${messageOf(error)}`)
    }
    if (pairs.length === 0) {
      const fallback = fallbackPairsForText(linkText)
      pairs = fallback.map((pair) => ({ ...pair, sourceImageIndex: null }))
    }
    const drafts: CopyDraft[] = []
    for (const [index, pair] of pairs.entries()) {
      const normalized = normalizePair(pair, index)
      if (!normalized) continue
      drafts.push({
        ...normalized,
        sourceImageIndex: null,
        sourceLayout: 'link-text',
        origin: 'link-text',
      })
    }
    const copy = finalizeCopyItems(drafts, warnings)
    if (copy.length === 0) {
      throw new AppError({ kind: 'validation', message: '链接没有可拆解为双格的文字内容' })
    }
    warnings.push(`链接没有可识别的原图文字，已按标题/正文/标签拆为 ${copy.length} 组双格`)
    return { copy, warnings }
  }

  const directByImage = new Map<number, PairDraft>()
  const convertAnalyses: SourceImageAnalysis[] = []
  for (const analysis of analyses) {
    const hasText = analysis.blocks.some((block) => block.text.trim())
    if (!hasText) {
      warnings.push(`第 ${analysis.imageIndex + 1} 张没有可识别文字，已跳过`)
      continue
    }
    const direct = extractTwoPanelPair(analysis)
    if (direct) directByImage.set(analysis.imageIndex, direct)
    else convertAnalyses.push(analysis)
  }

  let convertedByImage = new Map<number, PairDraft[]>()
  let conversionFailed = false
  if (convertAnalyses.length > 0) {
    try {
      const converted = await requestConversion({
        source: input.source,
        analyses: convertAnalyses,
        linkTextOnly: false,
        linkText: '',
        signal: input.signal,
      })
      if (converted.truncated) warnings.push(`拆解素材超过 ${REDRAW_COPY_RAW_MAX} 字，已截断超长部分`)
      convertedByImage = validateConvertedPairs(converted.pairs, convertAnalyses, warnings)
    } catch (error) {
      if (input.signal?.aborted) throw error
      conversionFailed = true
      warnings.push(`自动拆解为双格失败，已按原文拆分：${messageOf(error)}`)
    }
  }

  const convertIndexes = new Set(convertAnalyses.map((analysis) => analysis.imageIndex))
  const drafts: CopyDraft[] = []
  for (const analysis of analyses) {
    const imageIndex = analysis.imageIndex
    const direct = directByImage.get(imageIndex)
    if (direct) {
      const normalized = normalizePair(direct, imageIndex)
      if (!normalized) continue
      drafts.push({
        ...normalized,
        sourceImageIndex: imageIndex,
        sourceLayout: 'two-panel',
        origin: 'original',
      })
      continue
    }
    if (!convertIndexes.has(imageIndex)) continue

    let pairs = convertedByImage.get(imageIndex) ?? []
    if (pairs.length === 0) {
      pairs = fallbackPairsForAnalysis(analysis)
      if (!conversionFailed && pairs.length > 0) {
        warnings.push(`第 ${imageIndex + 1} 张未返回双格结果，已按原文拆分`)
      }
    }
    const sourceLayout = layoutOfAnalysis(analysis)
    const layoutItems: CopyDraft[] = []
    for (const [pairIndex, pair] of pairs.entries()) {
      const normalized = normalizePair(pair, pairIndex)
      if (!normalized) continue
      layoutItems.push({
        ...normalized,
        sourceImageIndex: imageIndex,
        sourceLayout,
        origin: 'split',
      })
    }
    if (layoutItems.length > 0) {
      drafts.push(...layoutItems)
      warnings.push(`第 ${imageIndex + 1} 张为${layoutLabel(sourceLayout)}，已自动拆为 ${layoutItems.length} 组双格`)
      if (layoutItems.some((item) => item.inferredBottom)) {
        warnings.push(`第 ${imageIndex + 1} 张文案不足，下格已自动补写`)
      }
    }
  }

  const copy = finalizeCopyItems(drafts, warnings)
  if (copy.length === 0) {
    throw new AppError({ kind: 'validation', message: '链接没有可拆解为双格的文字内容' })
  }
  return { copy, warnings }
}

/** 用单张来源图的新拆解结果替换旧文案项，并把其余文案重排成连续 index。 */
export function replaceSourceCopyItems(
  previous: RedrawCopyItem[],
  sourceImageIndex: number,
  replacements: RedrawCopyItem[],
): ReplaceSourceCopyResult {
  const indexMap = new Map<number, number>()
  const affectedIndexes: number[] = []
  const insertedIndexes: number[] = []
  const next: RedrawCopyItem[] = []
  let inserted = false
  const insert = () => {
    for (const replacement of replacements) {
      const index = next.length
      next.push({ ...replacement, index, sourceImageIndex })
      insertedIndexes.push(index)
    }
    inserted = true
  }
  for (const item of previous) {
    if (sourceImageIndexOf(item) === sourceImageIndex) {
      affectedIndexes.push(item.index)
      if (!inserted) insert()
      continue
    }
    const index = next.length
    indexMap.set(item.index, index)
    next.push({ ...item, index })
  }
  if (!inserted) insert()
  return { copy: next, indexMap, affectedIndexes, insertedIndexes }
}

/** 面板/提示词等以 slot=index*2+(top?0:1) 为 key 的表，按 copy index 映射重排。 */
export function remapCopySlotRecord<T>(record: Record<number, T>, indexMap: Map<number, number>): Record<number, T> {
  const next: Record<number, T> = {}
  for (const [rawKey, value] of Object.entries(record)) {
    const key = Number(rawKey)
    if (!Number.isFinite(key)) continue
    const nextBase = indexMap.get(Math.floor(key / 2))
    if (nextBase === undefined) continue
    next[nextBase * 2 + (key % 2)] = value as T
  }
  return next
}

/** 成图/QA 等以 copy index 为 key 的表，按 copy index 映射重排。 */
export function remapCopyIndexRecord<T>(record: Record<number, T>, indexMap: Map<number, number>): Record<number, T> {
  const next: Record<number, T> = {}
  for (const [rawKey, value] of Object.entries(record)) {
    const key = Number(rawKey)
    if (!Number.isFinite(key)) continue
    const nextIndex = indexMap.get(key)
    if (nextIndex === undefined) continue
    next[nextIndex] = value as T
  }
  return next
}
