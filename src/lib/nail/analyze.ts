/** 用视觉模型读取穿戴甲设计图，提取可编辑的款式规格和标题建议。 */

import { ENDPOINTS, isEndpointConfigured } from '../endpoints.ts'
import { AppError } from '../errors.ts'
import type { ChatContentPart } from '../openai'
import { extractJson } from '../openai/extract-json.ts'
import { chatJson } from '../openai/json.ts'
import { NAIL_LENGTHS, NAIL_SHAPES } from './presets.ts'
import type { NailSpec } from './types.ts'

export interface NailAnalysis {
  shape: string
  length: string
  palette: string
  style: string
  decorations: string
  notes: string
  title: string
  tags: string[]
}

const SHAPE_VALUES = new Set(NAIL_SHAPES.map((item) => item.value))
const LENGTH_VALUES = new Set(NAIL_LENGTHS.map((item) => item.value))

const ANALYSIS_SYSTEM_PROMPT = `你是穿戴甲款式分析助手。用户会给你 1-3 张穿戴甲设计图或商品图，请只描述图片中可见的信息，不要猜品牌、IP 或价格。
只输出 JSON：
{
  "shape": "square|squoval|oval|almond|coffin|stiletto",
  "length": "short|medium|long|extra-long",
  "palette": "主要颜色，用简短中文或英文描述",
  "style": "风格标签，如法式/猫眼/渐变/复古等",
  "decorations": "可见的装饰，如钻饰/珍珠/金属线/立体花等",
  "notes": "一句话款式摘要，方便后续生图",
  "title": "一条不超过 60 个字符的英文商品标题",
  "tags": ["3-6 个英文或中文标签，不要带 #"]
}
规则：
- 看不清的字段填空字符串；不要编造。
- shape/length 只能从给定枚举里选一个；无法判断时填 "almond" 和 "medium"。
- title 只基于可见颜色、工艺和场景，不写品牌、不写虚假材质、不写 "best" 等夸张词。
- tags 去重，去掉开头的 #。`

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {}
}

function readString(value: unknown, maxLength = 300): string {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : ''
}

function parseTags(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  const seen = new Set<string>()
  const tags: string[] = []
  for (const item of value) {
    if (typeof item !== 'string') continue
    const tag = item.replace(/^#+/, '').trim().slice(0, 40)
    if (!tag) continue
    const key = tag.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    tags.push(tag)
    if (tags.length >= 8) break
  }
  return tags
}

export function parseNailAnalysis(raw: string): NailAnalysis {
  const record = asRecord(extractJson(raw))
  const shape = readString(record.shape, 30)
  const length = readString(record.length, 30)
  return {
    shape: SHAPE_VALUES.has(shape) ? shape : 'almond',
    length: LENGTH_VALUES.has(length) ? length : 'medium',
    palette: readString(record.palette, 120),
    style: readString(record.style, 120),
    decorations: readString(record.decorations, 160),
    notes: readString(record.notes, 300),
    title: readString(record.title, 120),
    tags: parseTags(record.tags),
  }
}

export function applyNailAnalysis(spec: NailSpec, analysis: NailAnalysis): NailSpec {
  return {
    ...spec,
    shape: analysis.shape || spec.shape,
    length: analysis.length || spec.length,
    palette: analysis.palette || spec.palette,
    style: analysis.style || spec.style,
    decorations: analysis.decorations || spec.decorations,
    notes: spec.notes.trim() ? spec.notes : analysis.notes,
  }
}

export async function analyzeNailDesign(input: {
  images: string[]
  notes?: string
  signal?: AbortSignal
}): Promise<NailAnalysis> {
  if (!isEndpointConfigured(ENDPOINTS.text)) {
    throw new AppError({ kind: 'validation', message: '未配置文本模型，无法读取款式' })
  }
  const images = input.images.filter(Boolean).slice(0, 3)
  if (images.length === 0) {
    throw new AppError({ kind: 'validation', message: '请先上传至少一张设计图' })
  }
  const content: ChatContentPart[] = [
    {
      type: 'text',
      text: [`用户备注：${input.notes?.trim() || '无'}`, '请分析下面的穿戴甲设计图，并输出指定 JSON。'].join('\n'),
    },
    ...images.map((url) => ({
      type: 'image_url' as const,
      image_url: { url, detail: 'high' as const },
    })),
  ]

  const result = await chatJson(
    { baseUrl: ENDPOINTS.text.baseUrl },
    {
      model: ENDPOINTS.text.model,
      messages: [
        { role: 'system', content: ANALYSIS_SYSTEM_PROMPT },
        { role: 'user', content },
      ],
      temperature: 0.2,
      stream: true,
      extra: { thinking: { type: 'disabled' } },
    },
    {
      baseMaxTokens: 1_500,
      maxMaxTokens: 3_000,
      retryPrompt:
        '上次输出无法解析。请只输出一个 JSON 对象，包含 shape、length、palette、style、decorations、notes、title、tags 字段；不要 Markdown 代码块或解释。',
      signal: input.signal,
      connectTimeoutMs: 60_000,
      idleTimeoutMs: 180_000,
      logLabel: '美甲·款式解析',
      parse: parseNailAnalysis,
    },
  )
  return result.data
}
