/**
 * 服装拆解的纯数据层：品类与部件预设、模型结果归一化、持久化清洗。
 * 这里不发起请求，便于单测覆盖所有容错分支。
 */
import { uid } from '../image-utils'
import type { GenParams } from '../types'
import type {
  GarmentAnalysisResult,
  GarmentCategory,
  GarmentColor,
  GarmentEvidence,
  GarmentGenerationStatus,
  GarmentPart,
  GarmentProject,
  GarmentSource,
  GarmentSourceView,
  GarmentSpec,
  GarmentVariant,
  GarmentVariantChange,
  GarmentVariantPreset,
} from './types'

export const MAX_GARMENT_SOURCES = 8
export const MAX_GARMENT_PARTS = 20
export const MAX_GARMENT_VARIANTS = 12
const MAX_TEXT = 240
const MAX_LIST_ITEMS = 12
const MAX_LIST_TEXT = 120

export const GARMENT_CATEGORY_LABELS: Record<GarmentCategory, string> = {
  tshirt: 'T 恤',
  shirt: '衬衫',
  knit: '针织衫',
  hoodie: '卫衣',
  jacket: '夹克',
  coat: '大衣',
}

export const GARMENT_CATEGORY_EN: Record<GarmentCategory, string> = {
  tshirt: 'T-shirt',
  shirt: 'button-up shirt',
  knit: 'knit sweater',
  hoodie: 'hoodie',
  jacket: 'jacket',
  coat: 'coat',
}

export const GARMENT_EVIDENCE_LABELS: Record<GarmentEvidence, string> = {
  visible: '可见',
  inferred: '推定',
  assumed: '假设',
}

export const GARMENT_SOURCE_VIEW_LABELS: Record<GarmentSourceView, string> = {
  front: '正面',
  back: '背面',
  detail: '细节',
  other: '其他',
}

export const GARMENT_VARIANT_PRESET_LABELS: Record<GarmentVariantPreset, string> = {
  color: '换色',
  fabric: '换面料',
  detail: '改细节',
  silhouette: '改版型',
}

export interface GarmentPartPreset {
  name: string
  nameEn: string
  role: string
}

const BASE_PARTS: GarmentPartPreset[] = [
  { name: '前片', nameEn: 'front panel', role: '决定前身廓形、门襟与省道位置' },
  { name: '后片', nameEn: 'back panel', role: '决定后背廓形与分割线' },
  { name: '领子', nameEn: 'collar', role: '领型与领座结构' },
  { name: '袖子', nameEn: 'sleeve', role: '袖型、袖山与袖窿吃势' },
  { name: '袖口', nameEn: 'cuff', role: '袖口收口方式与宽度' },
  { name: '门襟', nameEn: 'placket', role: '开合方式、门襟宽度与扣位' },
  { name: '口袋', nameEn: 'pocket', role: '口袋类型、位置与袋口工艺' },
  { name: '下摆', nameEn: 'hem', role: '下摆收边或罗纹结构' },
  { name: '里布', nameEn: 'lining', role: '里布结构、拼缝与配色' },
  { name: '唛头', nameEn: 'blank woven label', role: '尺码/洗水标位置，生成时保持空白' },
]

export const GARMENT_PARTS: Record<GarmentCategory, GarmentPartPreset[]> = {
  tshirt: BASE_PARTS.filter((part) => part.name !== '里布'),
  shirt: BASE_PARTS,
  knit: [...BASE_PARTS.filter((part) => part.name !== '里布'), { name: '罗纹', nameEn: 'ribbed knit trim', role: '领口、袖口与下摆罗纹' }],
  hoodie: [
    ...BASE_PARTS.filter((part) => part.name !== '里布'),
    { name: '帽子', nameEn: 'hood', role: '帽型、帽口与抽绳结构' },
    { name: '罗纹', nameEn: 'ribbed knit trim', role: '袖口与下摆罗纹' },
  ],
  jacket: BASE_PARTS,
  coat: [...BASE_PARTS, { name: '腰带', nameEn: 'belt', role: '腰带、腰袢与扣具' }],
}

export const EMPTY_SPEC: GarmentSpec = {
  category: 'shirt',
  categoryNote: '',
  silhouette: '',
  fit: '',
  length: '',
  collar: '',
  sleeves: '',
  cuffs: '',
  placket: '',
  pockets: '',
  hem: '',
  seams: [],
  lining: '',
  fabrics: [],
  weight: '',
  stretch: '',
  sheen: '',
  crafts: [],
  trims: [],
  colors: [],
  pattern: '',
  brandMarks: [],
  unknowns: [],
  summary: '',
}

export const DEFAULT_GARMENT_PARAMS: GenParams = {
  size: '1024x1024',
  quality: 'high',
  background: 'opaque',
  output_format: 'png',
}

export function isGarmentCategory(value: unknown): value is GarmentCategory {
  return value === 'tshirt' || value === 'shirt' || value === 'knit' || value === 'hoodie' || value === 'jacket' || value === 'coat'
}

/** 模型可能返回中文品类，按关键词归到六个枚举值 */
export function normalizeCategory(value: unknown): GarmentCategory {
  if (isGarmentCategory(value)) return value
  const text = typeof value === 'string' ? value.toLowerCase() : ''
  if (/卫衣|连帽|hoodie/.test(text)) return 'hoodie'
  if (/大衣|风衣|呢子|coat|overcoat/.test(text)) return 'coat'
  if (/夹克|外套|冲锋衣|jacket/.test(text)) return 'jacket'
  if (/针织|毛衣|开衫|knit|sweater|cardigan/.test(text)) return 'knit'
  if (/衬衫|衬衣|shirt/.test(text)) return 'shirt'
  if (/t恤|短袖|tee|tshirt/.test(text)) return 'tshirt'
  return 'shirt'
}

export function isGarmentEvidence(value: unknown): value is GarmentEvidence {
  return value === 'visible' || value === 'inferred' || value === 'assumed'
}

function isSourceView(value: unknown): value is GarmentSourceView {
  return value === 'front' || value === 'back' || value === 'detail' || value === 'other'
}

function isVariantPreset(value: unknown): value is GarmentVariantPreset {
  return value === 'color' || value === 'fabric' || value === 'detail' || value === 'silhouette'
}

function isGenerationStatus(value: unknown): value is GarmentGenerationStatus {
  return value === 'idle' || value === 'generating' || value === 'done' || value === 'failed'
}

/** 模型可能返回中文或英文证据词，统一到三档 */
export function normalizeEvidence(value: unknown): GarmentEvidence {
  if (isGarmentEvidence(value)) return value
  if (typeof value !== 'string') return 'assumed'
  const text = value.trim()
  if (/可见|清晰|visible|clear/i.test(text)) return 'visible'
  if (/推定|推断|推测|infer/i.test(text)) return 'inferred'
  return 'assumed'
}

function pickString(value: unknown, max = MAX_TEXT): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : ''
}

function pickList(value: unknown, maxItems = MAX_LIST_ITEMS, maxText = MAX_LIST_TEXT): string[] {
  const raw = Array.isArray(value)
    ? value
    : typeof value === 'string'
      ? value.split(/\n|;|；/)
      : []
  const list: string[] = []
  for (const entry of raw) {
    const text = typeof entry === 'string' ? entry.trim().slice(0, maxText) : ''
    if (!text || list.includes(text)) continue
    list.push(text)
    if (list.length >= maxItems) break
  }
  return list
}

function pickColors(value: unknown): GarmentColor[] {
  if (!Array.isArray(value)) return []
  const colors: GarmentColor[] = []
  for (const entry of value) {
    if (!entry || typeof entry !== 'object') continue
    const obj = entry as Record<string, unknown>
    const hex = typeof obj.hex === 'string' && /^#[0-9a-f]{3,8}$/i.test(obj.hex.trim()) ? obj.hex.trim() : ''
    const name = pickString(obj.name, 40)
    if (!name && !hex) continue
    colors.push({ name: name || hex, hex: hex || '#cccccc', area: pickString(obj.area, 60) })
    if (colors.length >= 6) break
  }
  return colors
}

/** 归一化模型返回的 spec；缺字段补默认值，未知品类回退到衬衫 */
export function sanitizeSpec(raw: unknown): GarmentSpec {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  return {
    category: normalizeCategory(obj.category),
    categoryNote: pickString(obj.categoryNote),
    silhouette: pickString(obj.silhouette),
    fit: pickString(obj.fit),
    length: pickString(obj.length),
    collar: pickString(obj.collar),
    sleeves: pickString(obj.sleeves),
    cuffs: pickString(obj.cuffs),
    placket: pickString(obj.placket),
    pockets: pickString(obj.pockets),
    hem: pickString(obj.hem),
    seams: pickList(obj.seams),
    lining: pickString(obj.lining),
    fabrics: pickList(obj.fabrics),
    weight: pickString(obj.weight, 80),
    stretch: pickString(obj.stretch, 80),
    sheen: pickString(obj.sheen, 80),
    crafts: pickList(obj.crafts),
    trims: pickList(obj.trims),
    colors: pickColors(obj.colors),
    pattern: pickString(obj.pattern),
    brandMarks: pickList(obj.brandMarks),
    unknowns: pickList(obj.unknowns),
    summary: pickString(obj.summary, 400),
  }
}

/** 按中文名找品类预设，供自定义部件补齐英文名 */
export function findPartPreset(category: GarmentCategory, name: string): GarmentPartPreset | undefined {
  return matchPreset(name, GARMENT_PARTS[category])
}

function normalizeName(value: string): string {
  return value.replace(/[\s（）()【】\-_/]/g, '')
}

/** 预设部件的中文别名：模型常写得更具体，归并到同一个部件避免重复 */
const PART_SYNONYMS: Record<string, string[]> = {
  前片: ['前片', '前身', '大身', '左前片', '右前片'],
  后片: ['后片', '后背', '后身', '后幅'],
  领子: ['领子', '领', '领座', '翻领', '底领', '领部'],
  袖子: ['袖子', '袖', '袖山', '袖管', '大袖', '小袖'],
  袖口: ['袖口', '袖克夫', '袖头', '袖衩', '袖叉', '袖开叉', '袖开衩', '克夫'],
  门襟: ['门襟', '叠门', '开合', '襟'],
  口袋: ['口袋', '贴袋', '袋口', '胸袋', '插袋'],
  下摆: ['下摆', '摆边', '摆'],
  里布: ['里布', '内里', '衬里', '内衬'],
  唛头: ['唛头', '织唛', '洗水标', '主标', '领标', 'label'],
  帽子: ['帽子', '帽', '兜帽', '连帽'],
  罗纹: ['罗纹', '螺纹'],
  腰带: ['腰带', '腰袢', '腰封'],
}

/** 同一部件被模型多次提到时，取最强的证据等级和最长描述 */
function pickBest(candidates: Array<{ role: string; evidence: GarmentEvidence }>): {
  role: string
  evidence: GarmentEvidence
} | undefined {
  if (candidates.length === 0) return undefined
  const rank: Record<GarmentEvidence, number> = { visible: 3, inferred: 2, assumed: 1 }
  return [...candidates].sort(
    (a, b) => rank[b.evidence] - rank[a.evidence] || b.role.length - a.role.length,
  )[0]
}

/** 精确匹配优先；再查别名；单字按前缀取最短，多字按包含关系取最长 */
function matchPreset(name: string, presets: GarmentPartPreset[]): GarmentPartPreset | undefined {
  const target = normalizeName(name)
  if (!target) return undefined
  const exact = presets.find((preset) => normalizeName(preset.name) === target)
  if (exact) return exact
  // 别名分两轮：先完全相等，再按最长别名包含，避免「袖」抢走「袖克夫」
  const aliases = presets.flatMap((preset) =>
    (PART_SYNONYMS[preset.name] ?? []).map((alias) => ({ preset, alias: normalizeName(alias) })),
  )
  const exactAlias = aliases.find((item) => item.alias === target)
  if (exactAlias) return exactAlias.preset
  const partialAlias = aliases
    .filter((item) => target.includes(item.alias))
    .sort((a, b) => b.alias.length - a.alias.length)[0]
  if (partialAlias) return partialAlias.preset
  const prefixed = presets.filter((preset) => normalizeName(preset.name).startsWith(target))
  if (prefixed.length > 0) {
    return [...prefixed].sort((a, b) => a.name.length - b.name.length)[0]
  }
  if (target.length < 2) return undefined
  return [...presets]
    .filter((preset) => preset.name.length >= 2 && (target.includes(preset.name) || preset.name.includes(target)))
    .sort((a, b) => b.name.length - a.name.length)[0]
}

/**
 * 用品类预设做骨架合并模型返回的部件：
 * 预设保证英文名与结构完整；模型只提供证据等级和角色描述，同义部件合并，未匹配的丢弃。
 */
export function buildPartsFromAnalysis(
  category: GarmentCategory,
  rawParts: unknown,
  createId: (prefix: string) => string = uid,
): GarmentPart[] {
  const presets = GARMENT_PARTS[category]
  const incoming: Array<{ name: string; role: string; evidence: GarmentEvidence }> = []
  if (Array.isArray(rawParts)) {
    for (const entry of rawParts) {
      if (!entry || typeof entry !== 'object') continue
      const obj = entry as Record<string, unknown>
      const name = pickString(obj.name, 40)
      if (!name) continue
      incoming.push({
        name,
        role: pickString(obj.role, 160),
        evidence: normalizeEvidence(obj.evidence),
      })
    }
  }

  // 先对全部预设做一次匹配，避免单预设匹配时「袖」同时命中袖子和袖口
  const matchedPresets = incoming.map((item) => matchPreset(item.name, presets))
  return presets.map((preset) => {
    const matched = pickBest(
      incoming.filter((_, index) => matchedPresets[index] === preset),
    )
    return {
      id: createId('gp_'),
      name: preset.name,
      nameEn: preset.nameEn,
      role: matched?.role || preset.role,
      evidence: matched?.evidence ?? 'assumed',
      enabled: true,
      prompt: '',
      status: 'idle',
      imageIds: [],
    }
  })
}

export function createGarmentProject(options: { id?: string; now?: number } = {}): GarmentProject {
  const now = options.now ?? Date.now()
  return {
    version: 1,
    id: options.id ?? uid('g_'),
    title: '未命名服装',
    sources: [],
    parts: [],
    variants: [],
    analysisStatus: 'idle',
    params: { ...DEFAULT_GARMENT_PARAMS },
    createdAt: now,
    updatedAt: now,
  }
}

/** 项目标题：优先用户命名，否则按品类与日期生成 */
export function defaultGarmentTitle(spec: GarmentSpec | undefined, now = Date.now()): string {
  if (!spec) return '未命名服装'
  const date = new Date(now)
  const stamp = `${String(date.getMonth() + 1).padStart(2, '0')}${String(date.getDate()).padStart(2, '0')}`
  return `${GARMENT_CATEGORY_LABELS[spec.category]}拆解 ${stamp}`
}

function sanitizeSource(raw: unknown): GarmentSource | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const obj = raw as Record<string, unknown>
  if (!(obj.blob instanceof Blob)) return undefined
  return {
    id: typeof obj.id === 'string' && obj.id.trim() ? obj.id : uid('gs_'),
    blob: obj.blob,
    thumb: obj.thumb instanceof Blob ? obj.thumb : obj.blob,
    view: isSourceView(obj.view) ? obj.view : 'other',
    name: pickString(obj.name, 120) || '商品图',
  }
}

function sanitizePart(raw: unknown): GarmentPart | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const obj = raw as Record<string, unknown>
  const name = pickString(obj.name, 40)
  if (!name) return undefined
  const interrupted = obj.status === 'generating'
  return {
    id: typeof obj.id === 'string' && obj.id.trim() ? obj.id : uid('gp_'),
    name,
    nameEn: pickString(obj.nameEn, 60) || 'component',
    role: pickString(obj.role, 160),
    evidence: normalizeEvidence(obj.evidence),
    enabled: obj.enabled !== false,
    prompt: typeof obj.prompt === 'string' ? obj.prompt : '',
    status: interrupted ? 'failed' : isGenerationStatus(obj.status) ? obj.status : 'idle',
    taskId: typeof obj.taskId === 'string' ? obj.taskId : undefined,
    imageIds: Array.isArray(obj.imageIds) ? obj.imageIds.filter((item): item is string => typeof item === 'string') : [],
    error: interrupted ? '上次生成被中断，可重试' : typeof obj.error === 'string' ? obj.error : undefined,
  }
}

/** 改动清单：至少一项由调用方校验；这里只做字段与长度归一化 */
export function pickVariantChanges(raw: unknown): GarmentVariantChange[] {
  const changes: GarmentVariantChange[] = []
  if (!Array.isArray(raw)) return changes
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue
    const item = entry as Record<string, unknown>
    const field = pickString(item.field, 60)
    const to = pickString(item.to, 160)
    if (!field || !to) continue
    changes.push({ field, from: pickString(item.from, 160), to })
    if (changes.length >= 6) break
  }
  return changes
}

function sanitizeVariant(raw: unknown): GarmentVariant | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const obj = raw as Record<string, unknown>
  const name = pickString(obj.name, 60)
  if (!name) return undefined
  const interrupted = obj.status === 'generating'
  return {
    id: typeof obj.id === 'string' && obj.id.trim() ? obj.id : uid('gv_'),
    name,
    preset: isVariantPreset(obj.preset) ? obj.preset : 'color',
    changes: pickVariantChanges(obj.changes),
    prompt: typeof obj.prompt === 'string' ? obj.prompt : '',
    status: interrupted ? 'failed' : isGenerationStatus(obj.status) ? obj.status : 'idle',
    taskId: typeof obj.taskId === 'string' ? obj.taskId : undefined,
    imageIds: Array.isArray(obj.imageIds) ? obj.imageIds.filter((item): item is string => typeof item === 'string') : [],
    error: interrupted ? '上次生成被中断，可重试' : typeof obj.error === 'string' ? obj.error : undefined,
  }
}

function sanitizeParams(raw: unknown): GenParams {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  return {
    size: pickString(obj.size, 20) || DEFAULT_GARMENT_PARAMS.size,
    quality: pickString(obj.quality, 20) || DEFAULT_GARMENT_PARAMS.quality,
    background: pickString(obj.background, 20) || DEFAULT_GARMENT_PARAMS.background,
    output_format: pickString(obj.output_format, 20) || DEFAULT_GARMENT_PARAMS.output_format,
  }
}

/** 读取持久化项目时的完整校验；非法记录返回 undefined */
export function sanitizeGarmentProject(raw: unknown): GarmentProject | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const obj = raw as Record<string, unknown>
  if (obj.version !== 1) return undefined
  const id = typeof obj.id === 'string' && obj.id.trim() ? obj.id : ''
  if (!id) return undefined

  const sources: GarmentSource[] = []
  if (Array.isArray(obj.sources)) {
    for (const entry of obj.sources) {
      const source = sanitizeSource(entry)
      if (source) sources.push(source)
      if (sources.length >= MAX_GARMENT_SOURCES) break
    }
  }

  const parts: GarmentPart[] = []
  if (Array.isArray(obj.parts)) {
    for (const entry of obj.parts) {
      const part = sanitizePart(entry)
      if (part) parts.push(part)
      if (parts.length >= MAX_GARMENT_PARTS) break
    }
  }

  const variants: GarmentVariant[] = []
  if (Array.isArray(obj.variants)) {
    for (const entry of obj.variants) {
      const variant = sanitizeVariant(entry)
      if (variant) variants.push(variant)
      if (variants.length >= MAX_GARMENT_VARIANTS) break
    }
  }

  const sheet =
    obj.sheet && typeof obj.sheet === 'object' && (obj.sheet as { blob?: unknown }).blob instanceof Blob
      ? {
          blob: (obj.sheet as { blob: Blob }).blob,
          width: typeof (obj.sheet as { width?: unknown }).width === 'number' ? (obj.sheet as { width: number }).width : 0,
          height: typeof (obj.sheet as { height?: unknown }).height === 'number' ? (obj.sheet as { height: number }).height : 0,
          createdAt:
            typeof (obj.sheet as { createdAt?: unknown }).createdAt === 'number'
              ? (obj.sheet as { createdAt: number }).createdAt
              : Date.now(),
        }
      : undefined

  const analysisStatus =
    obj.analysisStatus === 'analyzing' ? 'failed' : obj.analysisStatus === 'ready' || obj.analysisStatus === 'failed' ? obj.analysisStatus : 'idle'
  const now = Date.now()

  return {
    version: 1,
    id,
    title: pickString(obj.title, 80) || '未命名服装',
    sources,
    spec: obj.spec ? sanitizeSpec(obj.spec) : undefined,
    parts,
    variants,
    analysisStatus,
    analysisError:
      obj.analysisStatus === 'analyzing'
        ? '上次拆解被中断，可重试'
        : typeof obj.analysisError === 'string'
          ? obj.analysisError
          : undefined,
    analysisWarning: typeof obj.analysisWarning === 'string' ? obj.analysisWarning : undefined,
    sheet,
    params: sanitizeParams(obj.params),
    createdAt: typeof obj.createdAt === 'number' ? obj.createdAt : now,
    updatedAt: typeof obj.updatedAt === 'number' ? obj.updatedAt : now,
  }
}

/** 分析阶段的轻量统计，面板和 stepper 共用 */
export function countGarmentParts(parts: GarmentPart[]): { total: number; done: number; visible: number; assumed: number } {
  return {
    total: parts.length,
    done: parts.filter((part) => part.status === 'done' && part.imageIds.length > 0).length,
    visible: parts.filter((part) => part.evidence === 'visible').length,
    assumed: parts.filter((part) => part.evidence === 'assumed').length,
  }
}

export function buildAnalysisResult(rawSpec: unknown, rawParts: unknown, warnings: unknown): GarmentAnalysisResult {
  const spec = sanitizeSpec(rawSpec)
  const parts = buildPartsFromAnalysis(spec.category, rawParts)
  return { spec, parts, warnings: pickList(warnings, 6) }
}
