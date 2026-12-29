/** 美甲设计概念：LLM 自由构思、英文表单默认值、逐指细节与唯一指纹。 */

import { AppError } from '../errors.ts'
import { extractJson } from '../openai/extract-json.ts'
import { NAIL_LENGTHS, NAIL_PLATFORMS, NAIL_SHAPES, NAIL_SIZE_SYSTEMS } from './presets.ts'
import type { NailMode, NailPlatform, NailSpec } from './types.ts'

export const CONCEPT_FINGERS = ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky'] as const

export type NailConceptFingerName = (typeof CONCEPT_FINGERS)[number]

export interface NailConceptFinger {
  finger: NailConceptFingerName
  detail: string
}

export interface NailConceptCopy {
  title: string
  description: string
  tags: string[]
}

export interface NailConcept {
  code: string
  name: string
  shape: string
  length: string
  sizeSystem: string
  palette: string
  style: string
  decorations: string
  notes: string
  designPrompt: string
  fingers: NailConceptFinger[]
  copy: NailConceptCopy
}

export type NailConceptLockedSpec = Pick<NailSpec, 'shape' | 'length' | 'sizeSystem'>

const SHAPE_VALUES = new Set(NAIL_SHAPES.map((item) => item.value))
const LENGTH_VALUES = new Set(NAIL_LENGTHS.map((item) => item.value))
const SIZE_VALUES = new Set(NAIL_SIZE_SYSTEMS.map((item) => item.value))

const CONCEPT_SCHEMA = `{
  "name": "short English design name, 2-6 words, no brand or IP",
  "shape": "square|squoval|oval|almond|coffin|stiletto",
  "length": "short|medium|long|extra-long",
  "sizeSystem": "XS|S|M|L|custom",
  "palette": "English color story with color names and hex codes",
  "style": "English style and finish description",
  "decorations": "English decoration list with sizes, counts and placement",
  "notes": "one English sentence summarizing the design",
  "designPrompt": "2-3 detailed English sentences describing the overall design, materials, finish, light behavior and focal fingers",
  "fingers": [
    {"finger": "Thumb", "detail": "English per-finger spec: base color + hex, finish, technique, motif, decorations with size/count/placement"},
    {"finger": "Index", "detail": "..."},
    {"finger": "Middle", "detail": "..."},
    {"finger": "Ring", "detail": "..."},
    {"finger": "Pinky", "detail": "..."}
  ],
  "copy": {
    "title": "English product title, max 60 characters",
    "description": "2-4 English sentences about look, finish, wear occasions",
    "tags": ["3-6 lowercase English tags without #"]
  }
}`

const CONCEPT_SYSTEM_PROMPT = `You are a senior press-on nail designer and e-commerce copywriter.
Create original, commercially viable press-on nail sets. All values in the JSON MUST be in English.
Return ONLY one JSON object matching the schema below, with no markdown fences and no commentary.

Schema:
${CONCEPT_SCHEMA}

Rules:
- Every field must be non-empty English text. Never use Chinese.
- Use shape, length and sizeSystem values only from the allowed enums.
- The five fingers are a complete set: Thumb, Index, Middle, Ring, Pinky in that exact order.
- Each finger detail must state the base color (with hex), finish, technique, motif and exact decoration size, count and placement. Avoid vague words such as "pretty" or "detailed".
- Focus 1-2 fingers with richer art or hardware; keep the other fingers cohesive and simpler.
- Keep hardware practical: at most 8 pieces total, at most 2 large 3D charms, and never place a large charm on the pinky.
- copy.title must be at most 60 characters and based only on visible design attributes. Avoid brand names, IP names, prices and exaggerated claims such as "best".
- copy.tags must be 3-6 lowercase English tags without leading #.
- Make every new design clearly distinct. When asked for several designs, vary palette, finish, technique, motif and focal-finger layout between all of them.`

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function readText(value: unknown, maxLength: number): string {
  return typeof value === 'string' ? value.trim().replace(/\s+/g, ' ').slice(0, maxLength) : ''
}

function readRequired(record: Record<string, unknown>, key: string, maxLength: number): string {
  const value = readText(record[key], maxLength)
  if (!value) throw new Error(`LLM 结果缺少英文字段：${key}`)
  return value
}

function normalizeTags(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  const seen = new Set<string>()
  const tags: string[] = []
  for (const item of value) {
    if (typeof item !== 'string') continue
    const tag = item.replace(/^#+/, '').trim().toLowerCase().slice(0, 40)
    if (!tag) continue
    const key = tag.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    tags.push(tag)
    if (tags.length >= 6) break
  }
  return tags
}

function normalizeFingers(value: unknown): NailConceptFinger[] {
  if (!Array.isArray(value) || value.length !== CONCEPT_FINGERS.length) {
    throw new Error('LLM 结果的 fingers 必须包含 Thumb、Index、Middle、Ring、Pinky 五项')
  }
  const fingers: NailConceptFinger[] = []
  for (let index = 0; index < CONCEPT_FINGERS.length; index += 1) {
    const expected = CONCEPT_FINGERS[index] as NailConceptFingerName
    const raw = value[index]
    if (!isRecord(raw)) throw new Error(`LLM 结果的 fingers[${index}] 格式错误`)
    const fingerText = readText(raw.finger, 20).toLowerCase()
    if (fingerText !== expected.toLowerCase()) {
      throw new Error(`LLM 结果的第 ${index + 1} 根手指必须是 ${expected}`)
    }
    const detail = readText(raw.detail, 500)
    if (!detail) throw new Error(`LLM 结果缺少 ${expected} 的手指细节`)
    fingers.push({ finger: expected, detail })
  }
  return fingers
}

function normalizeLengthSet(value: unknown, fallback: string): string {
  return LENGTH_VALUES.has(String(value)) ? String(value) : fallback
}

function normalizeShape(value: unknown, fallback: string): string {
  return SHAPE_VALUES.has(String(value)) ? String(value) : fallback
}

function normalizeSizeSystem(value: unknown, fallback: string): string {
  return SIZE_VALUES.has(String(value)) ? String(value) : fallback
}

function normalizeConceptRecord(raw: unknown, locked?: Partial<NailConceptLockedSpec>): Omit<NailConcept, 'code'> {
  if (!isRecord(raw)) throw new Error('LLM 结果不是 JSON 对象')
  const name = readRequired(raw, 'name', 100)
  const palette = readRequired(raw, 'palette', 400)
  const style = readRequired(raw, 'style', 400)
  const decorations = readRequired(raw, 'decorations', 600)
  const notes = readRequired(raw, 'notes', 1000)
  const designPrompt = readRequired(raw, 'designPrompt', 1600)
  const fingers = normalizeFingers(raw.fingers)
  if (!isRecord(raw.copy)) throw new Error('LLM 结果缺少 copy 对象')
  const title = readText(raw.copy.title, 160)
  const description = readText(raw.copy.description, 2000)
  const tags = normalizeTags(raw.copy.tags)
  if (!title) throw new Error('LLM 结果缺少 copy.title')
  if (!description) throw new Error('LLM 结果缺少 copy.description')
  if (tags.length === 0) throw new Error('LLM 结果缺少 copy.tags')
  return {
    name,
    shape: locked?.shape ?? normalizeShape(raw.shape, 'almond'),
    length: locked?.length ?? normalizeLengthSet(raw.length, 'medium'),
    sizeSystem: locked?.sizeSystem ?? normalizeSizeSystem(raw.sizeSystem, 'S'),
    palette,
    style,
    decorations,
    notes,
    designPrompt,
    fingers,
    copy: { title, description, tags },
  }
}

function canonicalText(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ')
}

function hashString(value: string): number {
  let hash = 0x811c9dc5
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193)
  }
  return hash >>> 0
}

/** 对设计本体（不含名称与文案）计算稳定指纹，文案变化不会绕过历史去重。 */
export function conceptCode(
  input: Pick<
    NailConcept,
    'shape' | 'length' | 'sizeSystem' | 'palette' | 'style' | 'decorations' | 'notes' | 'designPrompt' | 'fingers'
  >,
): string {
  const canonical = [
    canonicalText(input.shape),
    canonicalText(input.length),
    canonicalText(input.sizeSystem),
    canonicalText(input.palette),
    canonicalText(input.style),
    canonicalText(input.decorations),
    canonicalText(input.notes),
    canonicalText(input.designPrompt),
    ...CONCEPT_FINGERS.map((finger, index) => {
      const entry = input.fingers[index]
      const detail = entry && entry.finger === finger ? canonicalText(entry.detail) : ''
      return `${canonicalText(finger)}:${detail}`
    }),
  ].join('|')
  const first = hashString(canonical).toString(16).padStart(8, '0')
  const second = hashString(`nail-concept:${canonical}`).toString(16).padStart(8, '0')
  return `NC-${first}${second}`
}

export function parseNailConcept(raw: string, locked?: Partial<NailConceptLockedSpec>): NailConcept {
  const body = normalizeConceptRecord(extractJson(raw), locked)
  return { ...body, code: conceptCode(body) }
}

export function parseNailConceptBatch(
  raw: string,
  count: number,
  locked?: Partial<NailConceptLockedSpec>,
): NailConcept[] {
  const root = extractJson(raw)
  if (!isRecord(root) || !Array.isArray(root.designs)) {
    throw new Error('LLM 结果必须是包含 designs 数组的 JSON 对象')
  }
  if (root.designs.length !== count) {
    throw new Error(`LLM 返回 ${root.designs.length} 款设计，需要正好 ${count} 款`)
  }
  const concepts = root.designs.map((item) => {
    const body = normalizeConceptRecord(item, locked)
    return { ...body, code: conceptCode(body) }
  })
  const seenCodes = new Set<string>()
  const seenNames = new Set<string>()
  for (const concept of concepts) {
    const nameKey = concept.name.toLowerCase()
    if (seenCodes.has(concept.code) || seenNames.has(nameKey)) {
      throw new Error('LLM 返回的批次里存在重复款式或重复名称')
    }
    seenCodes.add(concept.code)
    seenNames.add(nameKey)
  }
  return concepts
}

export function sanitizeNailConcept(value: unknown): NailConcept | null {
  try {
    const body = normalizeConceptRecord(value)
    return { ...body, code: conceptCode(body) }
  } catch {
    return null
  }
}

/** 把概念里的设计字段写入可编辑 spec，形状与尺码也作为默认值回填。 */
export function applyConceptToSpec(spec: NailSpec, concept: NailConcept): NailSpec {
  return {
    ...spec,
    shape: concept.shape,
    length: concept.length,
    sizeSystem: concept.sizeSystem,
    palette: concept.palette,
    style: concept.style,
    decorations: concept.decorations,
    notes: concept.notes,
  }
}

export function conceptSummary(concept: NailConcept): string {
  return `${concept.name} | ${concept.palette} | ${concept.style}`
}

function platformLabel(platform: NailPlatform): string {
  return NAIL_PLATFORMS.find((item) => item.id === platform)?.label ?? platform
}

function buildUserPrompt(input: {
  mode: NailMode
  platform: NailPlatform
  count: number
  locked?: Partial<NailConceptLockedSpec>
  brief?: string
  avoid: string[]
}): string {
  const lines = [
    `Task: design ${input.count === 1 ? '1 original press-on nail set' : `${input.count} original, clearly different press-on nail sets`} for ${platformLabel(input.platform)} (${input.mode === 'preview' ? 'custom nail preview' : 'e-commerce product listing'}).`,
    'Every field value must be in English.',
  ]
  if (input.locked?.shape && input.locked.length && input.locked.sizeSystem) {
    lines.push(
      `Shared nail spec is fixed; use exactly shape=${input.locked.shape}, length=${input.locked.length}, sizeSystem=${input.locked.sizeSystem}.`,
    )
  }
  if (input.brief?.trim()) lines.push(`Creative direction: ${input.brief.trim()}`)
  if (input.avoid.length > 0) {
    lines.push(
      'Avoid repeating any of these recently used concepts; invent fresh palettes, techniques, motifs and layouts:',
      ...input.avoid.slice(-30).map((item) => `- ${item}`),
    )
  }
  lines.push(
    input.count === 1
      ? 'Return one JSON object following the schema.'
      : `Return {"designs": [...]} with exactly ${input.count} design objects following the schema. Every design must use a unique name and differ in palette, finish/technique, motif and focal-finger layout.`,
  )
  return lines.join('\n')
}

export interface GenerateNailConceptOptions {
  mode: NailMode
  platform: NailPlatform
  brief?: string
  locked?: Partial<NailConceptLockedSpec>
  usedCodes?: Iterable<string>
  avoid?: NailConcept[]
  signal?: AbortSignal
}

export interface GenerateNailConceptsOptions extends GenerateNailConceptOptions {
  count: number
}

const MAX_CONCEPT_ATTEMPTS = 2

function rejectAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw new AppError({ kind: 'aborted', message: '已取消款式构思' })
  }
}

async function requestConcepts(input: {
  options: GenerateNailConceptsOptions
  count: number
  avoid: string[]
  locked?: Partial<NailConceptLockedSpec>
}): Promise<NailConcept[]> {
  const { options, count } = input
  rejectAborted(options.signal)
  const [{ ENDPOINTS }, { chatJson }] = await Promise.all([import('../endpoints.ts'), import('../openai/json.ts')])
  const baseMaxTokens = Math.min(8000, 1800 + count * 900)
  const parse =
    count === 1
      ? (raw: string) => [parseNailConcept(raw, input.locked)]
      : (raw: string) => parseNailConceptBatch(raw, count, input.locked)
  const result = await chatJson(
    { baseUrl: ENDPOINTS.text.baseUrl, apiKey: ENDPOINTS.text.apiKey },
    {
      model: ENDPOINTS.text.model,
      messages: [
        { role: 'system', content: CONCEPT_SYSTEM_PROMPT },
        {
          role: 'user',
          content: buildUserPrompt({
            mode: options.mode,
            platform: options.platform,
            count,
            locked: input.locked,
            brief: options.brief,
            avoid: input.avoid,
          }),
        },
      ],
      temperature: 0.9,
      stream: true,
      extra: { thinking: { type: 'disabled' } },
    },
    {
      baseMaxTokens,
      maxMaxTokens: 8000,
      retryPrompt:
        'The previous output was invalid. Return ONLY valid JSON in English with every required field, exactly five fingers in order, and unique designs. No markdown fences or commentary.',
      signal: options.signal,
      connectTimeoutMs: 60_000,
      idleTimeoutMs: 180_000,
      logLabel: count === 1 ? '美甲·LLM 构思款式' : `美甲·LLM 构思 ${count} 款`,
      parse,
    },
  )
  return result.data
}

/** 生成 count 款互不相同、且避开历史指纹的英文设计概念。 */
export async function generateNailConcepts(options: GenerateNailConceptsOptions): Promise<NailConcept[]> {
  const { ENDPOINTS, isEndpointConfigured } = await import('../endpoints.ts')
  if (!isEndpointConfigured(ENDPOINTS.text)) {
    throw new AppError({ kind: 'validation', message: '未配置文本模型，无法自动构思款式' })
  }
  const count = Math.max(1, Math.min(10, Math.floor(options.count) || 1))
  const used = new Set(options.usedCodes ?? [])
  const accepted: NailConcept[] = []
  const avoid = (options.avoid ?? []).map(conceptSummary)
  let lastError: unknown = null

  for (let attempt = 0; attempt < MAX_CONCEPT_ATTEMPTS && accepted.length < count; attempt += 1) {
    rejectAborted(options.signal)
    const remaining = count - accepted.length
    try {
      const batch = await requestConcepts({
        options: { ...options, count },
        count: remaining,
        avoid: [...avoid, ...accepted.map(conceptSummary)],
        locked: options.locked,
      })
      for (const concept of batch) {
        if (used.has(concept.code)) continue
        used.add(concept.code)
        accepted.push(concept)
        if (accepted.length >= count) break
      }
    } catch (error) {
      if (error instanceof AppError && error.kind === 'aborted') throw error
      lastError = error
    }
  }

  if (accepted.length < count) {
    if (accepted.length === 0 && lastError) throw lastError
    throw new AppError({
      kind: 'validation',
      message: `模型未能构思出 ${count} 款不重复设计（已获得 ${accepted.length} 款），请重试`,
    })
  }
  return accepted.slice(0, count)
}

export async function generateNailConcept(options: GenerateNailConceptOptions): Promise<NailConcept> {
  const [concept] = await generateNailConcepts({ ...options, count: 1 })
  if (!concept) throw new AppError({ kind: 'validation', message: '模型没有返回款式设计' })
  return concept
}
