/**
 * 反推分析字段的唯一白名单：视觉端点解析、项目恢复、图片反推草稿共用，
 * 避免新增字段时多处漏改。
 */
import type { ReverseAnalysis } from './types'

export const MAX_ANCHORS = 5

/** 除锚点外的文本字段；顺序与 AnalysisDetails 的展示一致 */
const TEXT_FIELDS = [
  'subject',
  'style',
  'composition',
  'lens',
  'depth',
  'lighting',
  'color',
  'texture',
  'mood',
  'postprocess',
  'text',
  'negative',
] as const

export const EMPTY_ANALYSIS: ReverseAnalysis = {
  anchors: [],
  subject: '',
  style: '',
  composition: '',
  lens: '',
  depth: '',
  lighting: '',
  color: '',
  texture: '',
  mood: '',
  postprocess: '',
  text: '',
  negative: '',
}

/** 去掉模型顺手加的列表前缀，例如「- 」「1. 」「1、」 */
function stripListPrefix(value: string): string {
  return value.replace(/^\s*(?:[-*•]|\d+[.)、])\s*/, '').trim()
}

/** 锚点支持数组或换行/分号分隔的字符串；去空、去重、最多 5 条 */
export function normalizeAnchors(raw: unknown): string[] {
  const values = Array.isArray(raw)
    ? raw
    : typeof raw === 'string'
      ? raw.split(/\n|;|；/)
      : []
  const anchors: string[] = []
  for (const value of values) {
    if (typeof value !== 'string') continue
    const text = stripListPrefix(value)
    if (!text || anchors.includes(text)) continue
    anchors.push(text)
    if (anchors.length >= MAX_ANCHORS) break
  }
  return anchors
}

/** 把模型返回值或旧版持久化数据归一化成完整分析；全空时返回 undefined */
export function sanitizeAnalysis(raw: unknown): ReverseAnalysis | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const obj = raw as Record<string, unknown>
  const analysis: ReverseAnalysis = {
    ...EMPTY_ANALYSIS,
    anchors: normalizeAnchors(obj.anchors),
  }
  for (const field of TEXT_FIELDS) {
    const value = obj[field]
    if (typeof value === 'string') analysis[field] = value.trim()
  }
  // 空数组是 truthy，不能直接用 Object.values(...).some(Boolean)
  const hasText = TEXT_FIELDS.some((field) => analysis[field])
  return hasText || analysis.anchors.length > 0 ? analysis : undefined
}
