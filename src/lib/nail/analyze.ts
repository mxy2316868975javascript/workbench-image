/** 用视觉模型读取穿戴甲设计图，提取可编辑的款式规格和标题建议。 */

import { AppError } from '../errors.ts'
import { resizeDataUrl } from '../image-data.ts'
import type { ChatContentPart } from '../openai'
import { extractJson } from '../openai/extract-json.ts'
import { syncNailPlans } from './plan.ts'
import { NAIL_LENGTHS, NAIL_SHAPES } from './presets.ts'
import type { NailCopy, NailDraft, NailSpec } from './types.ts'

export interface NailAnalysis {
  shape: string
  length: string
  palette: string
  style: string
  decorations: string
  notes: string
  designPrompt: string
  title: string
  description: string
  tags: string[]
}

const SHAPE_VALUES = new Set(NAIL_SHAPES.map((item) => item.value))
const LENGTH_VALUES = new Set(NAIL_LENGTHS.map((item) => item.value))

const ANALYSIS_SYSTEM_PROMPT = `You are a press-on nail design analyst. The user provides 1-3 press-on nail design or product images. Describe only what is visible; do not guess brands, IP or prices.
Every field value MUST be in English. Return ONLY one JSON object:
{
  "shape": "square|squoval|oval|almond|coffin|stiletto",
  "length": "short|medium|long|extra-long",
  "palette": "main colors in English, with color names and hex codes when clear",
  "style": "English style and finish tags, e.g. French, cat-eye, ombre, retro",
  "decorations": "visible decorations in English, e.g. rhinestones, pearls, metal lines, 3D charms",
  "notes": "one English sentence summarizing the design",
  "designPrompt": "2-3 detailed English sentences covering base colors, finish, technique, motif, decorations with placement, and focal fingers",
  "title": "an English product title under 60 characters",
  "description": "2-3 English sentences about the look, finish and wear occasions",
  "tags": ["3-6 lowercase English tags without #"]
}
Rules:
- If a field is not visible, use an empty string; do not invent.
- shape/length must be one value from the allowed enums; use "almond" and "medium" when unclear.
- Base title, description and tags only on visible colors, technique and scene. No brands, false materials, prices or exaggerated words such as "best".
- Deduplicate tags and remove leading #.`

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
    designPrompt: readString(record.designPrompt, 600),
    title: readString(record.title, 120),
    description: readString(record.description, 600),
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

export interface NailAnalysisSnapshot {
  id: string
  mode: NailDraft['mode']
  designImageIds: string[]
  spec: NailSpec
}

const SPEC_KEYS: Array<keyof NailSpec> = [
  'shape',
  'length',
  'sizeSystem',
  'sizes',
  'palette',
  'style',
  'decorations',
  'notes',
]

export function analysisSnapshot(draft: NailDraft): NailAnalysisSnapshot {
  return {
    id: draft.id,
    mode: draft.mode,
    designImageIds: [...draft.designImageIds],
    spec: { ...draft.spec },
  }
}

export function sameAnalysisSnapshot(left: NailAnalysisSnapshot, right: NailAnalysisSnapshot): boolean {
  return (
    left.id === right.id &&
    left.mode === right.mode &&
    left.designImageIds.length === right.designImageIds.length &&
    left.designImageIds.every((id, index) => id === right.designImageIds[index]) &&
    SPEC_KEYS.every((key) => left.spec[key] === right.spec[key])
  )
}

/** 只有设计图、模式和规格都没变时才应用旧分析结果，避免覆盖请求期间的新编辑。 */
export function applyNailAnalysisIfCurrent(
  draft: NailDraft,
  snapshot: NailAnalysisSnapshot,
  analysis: NailAnalysis,
): NailDraft | null {
  if (!sameAnalysisSnapshot(analysisSnapshot(draft), snapshot)) return null
  const spec = applyNailAnalysis(draft.spec, analysis)
  const copy: NailCopy = {
    ...draft.copy,
    title: draft.copy.title.trim() || analysis.title,
    description: draft.copy.description.trim() || analysis.description,
    tags: draft.copy.tags.length > 0 ? draft.copy.tags : analysis.tags,
  }
  return syncNailPlans({
    ...draft,
    spec,
    copy,
    designPrompt: draft.designPrompt.trim() || analysis.designPrompt || analysis.notes,
    updatedAt: new Date().toISOString(),
  })
}

export async function analyzeNailDesign(input: {
  images: string[]
  notes?: string
  signal?: AbortSignal
}): Promise<NailAnalysis> {
  const { ENDPOINTS, isEndpointConfigured } = await import('../endpoints.ts')
  if (!isEndpointConfigured(ENDPOINTS.text)) {
    throw new AppError({ kind: 'validation', message: '未配置文本模型，无法读取款式' })
  }
  const images = input.images.filter(Boolean).slice(0, 3)
  if (images.length === 0) {
    throw new AppError({ kind: 'validation', message: '请先上传至少一张设计图' })
  }
  const resizedImages = await Promise.all(images.map((url) => resizeDataUrl(url, 1280, 0.85)))
  const { chatJson } = await import('../openai/json.ts')
  const content: ChatContentPart[] = [
    {
      type: 'text',
      text: [
        `User notes: ${input.notes?.trim() || 'none'}`,
        'Analyze the press-on nail design images below and output the requested JSON in English.',
      ].join('\n'),
    },
    ...resizedImages.map((url) => ({
      type: 'image_url' as const,
      image_url: { url, detail: 'high' as const },
    })),
  ]

  const result = await chatJson(
    { baseUrl: ENDPOINTS.text.baseUrl, apiKey: ENDPOINTS.text.apiKey },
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
        'The previous output could not be parsed. Return ONLY a JSON object with shape, length, palette, style, decorations, notes, designPrompt, title, description and tags in English; no markdown fences or commentary.',
      signal: input.signal,
      connectTimeoutMs: 60_000,
      idleTimeoutMs: 180_000,
      logLabel: '美甲·款式解析',
      parse: parseNailAnalysis,
    },
  )
  return result.data
}
