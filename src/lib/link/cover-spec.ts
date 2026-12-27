/** 封面结构化拆解：原图只在这里作为识图输入，提取版式、文字、人物、元素清单和画风画像。 */
import { AppError } from '../errors.ts'
import type { LinkCoverLine, LinkCoverLineRole } from './types.ts'

export interface CoverSpecBox {
  /** 归一化坐标：0-1，左上角为原点 */
  x: number
  y: number
  width: number
  height: number
}

export type CoverSpecTextRole = 'title' | 'series' | 'badge' | 'caption' | 'seal' | 'watermark' | 'other'

export type CoverSpecFontStyle = 'song' | 'sans' | 'kai' | 'serif' | 'symbol' | 'other'

export interface CoverSpecText {
  id: string
  text: string
  role: CoverSpecTextRole
  box: CoverSpecBox
  orientation: 'horizontal' | 'vertical'
  color: string
  fontStyle: CoverSpecFontStyle
  align: 'left' | 'center' | 'right'
  weight: 'normal' | 'bold'
  required: boolean
}

export interface CoverSpecCharacter {
  id: string
  name: string
  role: string
  description: string
  pose: string
  props: string[]
  mascot: string
  box: CoverSpecBox
  required: boolean
}

export type CoverSpecElementKind = 'background' | 'prop' | 'decoration' | 'pattern' | 'seal' | 'other'

export interface CoverSpecElement {
  id: string
  kind: CoverSpecElementKind
  label: string
  description: string
  box?: CoverSpecBox
  required: boolean
}

export interface CoverSpecZone {
  id: string
  label: string
  description: string
  box: CoverSpecBox
}

export interface CoverAnalysisProfile {
  purpose: string
  medium: string
  subjectTypes: string[]
  composition: string
  camera: string
  lighting: string
  color: string
  materials: string
  depth: string
  contentMood: string
  postQuality: string
}

/** 插画画风指纹：只描述「怎么被画出来」，不重复主体身份和剧情。 */
export interface CoverStyleFingerprint {
  mediumRender: string
  lineSystem: string
  shapeLanguage: string
  shading: string
  colorGrammar: string
  brushTexture: string
  detailAllocation: string
  lightMood: string
  compositionRhythm: string
  postProcessing: string
}

export interface CoverStyleProfile {
  artStyle: string
  lineWork: string
  palette: string[]
  lighting: string
  texture: string
  mood: string
  detailFeatures: string[]
  /** 主要画风方向；冲突时保留证据更强、覆盖面积更大的一侧。 */
  primary: string
  /** 最多两个辅助技法，不能争夺主要方向。 */
  supporting: string[]
  fingerprint: CoverStyleFingerprint
}

export interface CoverSpec {
  version: 1
  aspectRatio: string
  background: string
  style: CoverStyleProfile
  analysis: CoverAnalysisProfile
  /** 3-5 个最影响复现的视觉锚点，生成提示词时置顶。 */
  visualAnchors: string[]
  /** 内容骨架中的主体/道具/背景关系与遮挡说明（不混入画风词）。 */
  sceneRelations: string[]
  typographyNotes: string
  qualityNotes: string[]
  negativeHints: string[]
  zones: CoverSpecZone[]
  texts: CoverSpecText[]
  characters: CoverSpecCharacter[]
  elements: CoverSpecElement[]
  richnessTargets: string[]
  qualityGaps: string[]
}

const DEFAULT_RICHNESS_TARGETS = [
  '细节密度不低于原图：人物服饰纹样、发丝、饰品、道具材质和背景纹理更细腻',
  '前景、中景、背景层次分明，环境道具和装饰元素比原图更丰富但不杂乱',
  '每个保留角色配齐原图对应的吉祥物、标志性道具和贴合角色职能的动作',
]

const DEFAULT_QUALITY_GAPS = ['人物和元素一个都不能少，画面保持干净无文字，避免人物粘连和肢体错误']

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function readString(value: unknown, maxLength: number): string {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : ''
}

function readStringArray(value: unknown, limit: number, maxLength: number): string[] {
  if (!Array.isArray(value)) return []
  return value
    .map((item) => readString(item, maxLength))
    .filter(Boolean)
    .slice(0, limit)
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function readNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value)
    if (Number.isFinite(parsed)) return parsed
  }
  return null
}

function fallbackBox(index: number, total: number): CoverSpecBox {
  if (total <= 0) return { x: 0.1, y: 0.1, width: 0.8, height: 0.2 }
  const columns = Math.min(4, Math.max(1, Math.ceil(Math.sqrt(total))))
  const rows = Math.ceil(total / columns)
  const width = 0.8 / columns
  const height = 0.7 / rows
  return {
    x: clamp(0.1 + (index % columns) * width, 0, 0.95),
    y: clamp(0.15 + Math.floor(index / columns) * height, 0, 0.95),
    width: Math.max(0.05, width - 0.01),
    height: Math.max(0.05, height - 0.01),
  }
}

function parseBox(value: unknown, fallback: CoverSpecBox): CoverSpecBox {
  if (!isRecord(value)) return fallback
  const x = readNumber(value.x)
  const y = readNumber(value.y)
  const width = readNumber(value.width)
  const height = readNumber(value.height)
  if (x === null || y === null || width === null || height === null) return fallback
  const normalized = {
    x: clamp(x, 0, 1),
    y: clamp(y, 0, 1),
    width: clamp(width, 0.005, 1),
    height: clamp(height, 0.005, 1),
  }
  normalized.width = Math.min(normalized.width, 1 - normalized.x)
  normalized.height = Math.min(normalized.height, 1 - normalized.y)
  if (normalized.width <= 0.004) normalized.width = 0.005
  if (normalized.height <= 0.004) normalized.height = 0.005
  return normalized
}

function parseTextRole(value: unknown): CoverSpecTextRole {
  const role = readString(value, 20).toLowerCase()
  if (
    role === 'title' ||
    role === 'series' ||
    role === 'badge' ||
    role === 'caption' ||
    role === 'seal' ||
    role === 'watermark' ||
    role === 'other'
  ) {
    return role
  }
  if (role === 'heading' || role === 'headline' || role === '主标题') return 'title'
  if (role === '印章') return 'seal'
  return 'other'
}

function parseFontStyle(value: unknown): CoverSpecFontStyle {
  const style = readString(value, 20).toLowerCase()
  if (
    style === 'song' ||
    style === 'sans' ||
    style === 'kai' ||
    style === 'serif' ||
    style === 'symbol' ||
    style === 'other'
  ) {
    return style
  }
  if (style.includes('宋')) return 'song'
  if (style.includes('黑')) return 'sans'
  if (style.includes('楷')) return 'kai'
  if (style.includes('衬线')) return 'serif'
  return 'other'
}

function parseAlign(value: unknown): 'left' | 'center' | 'right' {
  const align = readString(value, 12).toLowerCase()
  return align === 'left' || align === 'right' ? align : 'center'
}

function parseWeight(value: unknown): 'normal' | 'bold' {
  const weight = readString(value, 12).toLowerCase()
  return weight === 'bold' || weight === '700' || weight === '600' ? 'bold' : 'normal'
}

function parseOrientation(value: unknown): 'horizontal' | 'vertical' {
  const orientation = readString(value, 12).toLowerCase()
  return orientation === 'vertical' || orientation === '竖排' ? 'vertical' : 'horizontal'
}

function parseElementKind(value: unknown): CoverSpecElementKind {
  const kind = readString(value, 20).toLowerCase()
  if (
    kind === 'background' ||
    kind === 'prop' ||
    kind === 'decoration' ||
    kind === 'pattern' ||
    kind === 'seal' ||
    kind === 'other'
  ) {
    return kind
  }
  if (kind === '背景') return 'background'
  if (kind === '道具') return 'prop'
  if (kind === '装饰') return 'decoration'
  if (kind === '纹样') return 'pattern'
  if (kind === '印章') return 'seal'
  return 'other'
}

function containsAuthorTerm(value: string, authorTerms: string[]): boolean {
  if (!value || authorTerms.length === 0) return false
  const compact = value.replace(/\s+/g, '').toLowerCase()
  return authorTerms.some((term) => {
    const key = term.replace(/\s+/g, '').toLowerCase()
    return key.length > 0 && compact.includes(key)
  })
}

/** 把模型返回的任意对象归一成 CoverSpec；缺项给安全回退，保证渲染不会崩。 */
export function parseCoverSpec(value: unknown, options: { authorTerms?: string[] } = {}): CoverSpec {
  if (!isRecord(value)) throw new AppError({ kind: 'validation', message: '封面拆解结果不是 JSON 对象' })
  const authorTerms = (options.authorTerms ?? []).map((term) => term.trim()).filter(Boolean)
  const styleRecord = isRecord(value.style) ? value.style : {}
  const fingerprintRecord = isRecord(styleRecord.fingerprint) ? styleRecord.fingerprint : {}
  const artStyle = readString(styleRecord.artStyle, 240) || '清晰精致的手绘插画'
  const lineWork = readString(styleRecord.lineWork, 200) || '线条干净清晰，轮廓明确'
  const palette = readStringArray(styleRecord.palette, 10, 80)
  const lighting = readString(styleRecord.lighting, 160) || '柔和自然光，主体清楚'
  const texture = readString(styleRecord.texture, 160) || '细腻纸纹或材质肌理'
  const mood = readString(styleRecord.mood, 120) || '精致、有叙事感'
  const detailFeatures = readStringArray(styleRecord.detailFeatures, 12, 160)
  const fingerprint: CoverStyleFingerprint = {
    mediumRender: readString(fingerprintRecord.mediumRender, 240) || artStyle,
    lineSystem: readString(fingerprintRecord.lineSystem, 240) || lineWork,
    shapeLanguage: readString(fingerprintRecord.shapeLanguage, 240) || '形体比例协调、轮廓清晰、结构层次自然',
    shading: readString(fingerprintRecord.shading, 240) || '明暗层次清楚，主体与背景分离明确',
    colorGrammar:
      readString(fingerprintRecord.colorGrammar, 240) ||
      (palette.length > 0 ? `主辅点缀配色：${palette.join('、')}` : '配色统一，主体与背景分离清楚'),
    brushTexture: readString(fingerprintRecord.brushTexture, 240) || texture,
    detailAllocation:
      readString(fingerprintRecord.detailAllocation, 240) ||
      detailFeatures.join('；') ||
      '主体脸部与服饰细节密度最高，背景有细节但不抢主体',
    lightMood: readString(fingerprintRecord.lightMood, 240) || `${lighting}；${mood}`,
    compositionRhythm: readString(fingerprintRecord.compositionRhythm, 240) || '主体层级清楚，构图有主次节奏和留白',
    postProcessing:
      readString(fingerprintRecord.postProcessing, 240) || '画面清晰，保留原有纸纹/颗粒质感，不做过度锐化',
  }
  const style: CoverStyleProfile = {
    artStyle,
    lineWork,
    palette: palette.length ? palette : ['保持原配色倾向并提升层次'],
    lighting,
    texture,
    mood,
    detailFeatures,
    primary: readString(styleRecord.primary, 200) || artStyle,
    supporting: readStringArray(styleRecord.supporting, 3, 160).slice(0, 2),
    fingerprint,
  }

  const contentRecord = isRecord(value.content) ? value.content : {}
  const zonesRaw = Array.isArray(value.zones) ? value.zones : []
  const zones: CoverSpecZone[] = zonesRaw.flatMap((item, index) => {
    if (!isRecord(item)) return []
    const label = readString(item.label, 80) || `区域 ${index + 1}`
    return [
      {
        id: readString(item.id, 60) || `zone-${index + 1}`,
        label,
        description: readString(item.description, 400),
        box: parseBox(item.box, fallbackBox(index, zonesRaw.length)),
      },
    ]
  })

  const textsRaw = Array.isArray(value.texts)
    ? value.texts
    : Array.isArray(contentRecord.texts)
      ? contentRecord.texts
      : []
  const usedTextIds = new Set<string>()
  const texts: CoverSpecText[] = []
  textsRaw.forEach((item, index) => {
    if (!isRecord(item)) return
    const text = readString(item.text, 120)
    if (!text) return
    const rawRole = readString(item.role, 20).toLowerCase()
    // 旧规格中的角色标签/星座名/副标题文本直接丢弃。
    if (rawRole === 'label' || rawRole === '标签' || rawRole === '星座') return
    if (rawRole === 'subtitle' || rawRole === '副标题') return
    const role = parseTextRole(item.role)
    if (role === 'watermark' || containsAuthorTerm(text, authorTerms)) return
    let id = readString(item.id, 60) || `text-${index + 1}`
    while (usedTextIds.has(id)) id = `${id}-${index + 1}`
    usedTextIds.add(id)
    texts.push({
      id,
      text,
      role,
      box: parseBox(item.box, fallbackBox(index, textsRaw.length)),
      orientation: parseOrientation(item.orientation),
      color: readString(item.color, 60) || '#1b1a17',
      fontStyle: parseFontStyle(item.fontStyle),
      align: parseAlign(item.align),
      weight: parseWeight(item.weight),
      required: item.required !== false,
    })
  })

  const charactersRaw = Array.isArray(value.characters)
    ? value.characters
    : Array.isArray(contentRecord.characters)
      ? contentRecord.characters
      : []
  const usedCharacterIds = new Set<string>()
  const characters: CoverSpecCharacter[] = []
  charactersRaw.forEach((item, index) => {
    if (!isRecord(item)) return
    const description = readString(item.description, 500)
    const role = readString(item.role, 120)
    const name = readString(item.name, 80)
    if (!description && !role && !name) return
    let id = readString(item.id, 60) || `char-${index + 1}`
    while (usedCharacterIds.has(id)) id = `${id}-${index + 1}`
    usedCharacterIds.add(id)
    characters.push({
      id,
      name: name || `角色 ${index + 1}`,
      role: role || '画面主体角色',
      description,
      pose: readString(item.pose, 300),
      props: readStringArray(item.props, 12, 100),
      mascot: readString(item.mascot, 120),
      box: parseBox(item.box, fallbackBox(index, charactersRaw.length)),
      required: item.required !== false,
    })
  })

  const elementsRaw = Array.isArray(value.elements)
    ? value.elements
    : Array.isArray(contentRecord.elements)
      ? contentRecord.elements
      : []
  const usedElementIds = new Set<string>()
  const elements: CoverSpecElement[] = []
  elementsRaw.forEach((item, index) => {
    if (!isRecord(item)) return
    const label = readString(item.label, 120)
    const description = readString(item.description, 400)
    if (!label && !description) return
    if (containsAuthorTerm(`${label} ${description}`, authorTerms)) return
    let id = readString(item.id, 60) || `el-${index + 1}`
    while (usedElementIds.has(id)) id = `${id}-${index + 1}`
    usedElementIds.add(id)
    const kind = parseElementKind(item.kind)
    elements.push({
      id,
      kind,
      label: label || kind,
      description,
      ...(item.box !== undefined ? { box: parseBox(item.box, fallbackBox(index, elementsRaw.length)) } : {}),
      required: item.required !== false,
    })
  })

  if (texts.length === 0 && characters.length === 0 && elements.length === 0 && zones.length === 0) {
    throw new AppError({ kind: 'validation', message: '封面拆解结果没有识别到任何可用元素' })
  }

  const richnessTargets = readStringArray(value.richnessTargets, 10, 240)
  const qualityGaps = readStringArray(value.qualityGaps, 10, 240)
  const analysisRecord = isRecord(value.analysis) ? value.analysis : {}
  const analysis: CoverAnalysisProfile = {
    purpose: readString(analysisRecord.purpose, 160) || '图文封面',
    medium: readString(analysisRecord.medium, 200) || artStyle,
    subjectTypes: readStringArray(analysisRecord.subjectTypes, 10, 80),
    composition:
      readString(analysisRecord.composition, 400) ||
      zones.map((zone) => `${zone.label}：${zone.description || `${zone.box.x}-${zone.box.y}`}`).join('；'),
    camera: readString(analysisRecord.camera, 240) || '平视、主体居中、完整展示主体与背景层次',
    lighting: readString(analysisRecord.lighting, 240) || lighting,
    color: readString(analysisRecord.color, 240) || palette.join('、'),
    materials: readString(analysisRecord.materials, 240) || texture,
    depth: readString(analysisRecord.depth, 240) || '前景、中景、背景分层清楚',
    contentMood: readString(analysisRecord.contentMood, 240) || mood,
    postQuality: readString(analysisRecord.postQuality, 240) || '细节清晰、纹理自然、层次丰富',
  }
  const background = readString(value.background, 300) || '按原图背景气质重绘更细腻的底纹'
  const elementLabels = elements
    .slice(0, 4)
    .map((element) => element.label)
    .join('、')
  const fallbackAnchors = [
    characters.length > 0
      ? `${characters.length} 个人物分布在画面${zones[0] ? `的${zones[0].label}下方` : '四周'}，彼此位置和遮挡关系保持原构图`
      : '',
    elements.length > 0 ? `关键背景元素：${elementLabels}` : '',
    '顶部保留干净暖米白标题留白区，不绘制任何文字',
    background ? `背景：${background}` : '',
  ].filter(Boolean)
  const visualAnchorsRaw = readStringArray(value.visualAnchors, 5, 260)
  const visualAnchors = visualAnchorsRaw.length > 0 ? visualAnchorsRaw : fallbackAnchors.slice(0, 5)
  if (visualAnchors.length === 0) visualAnchors.push('保持原图主体、构图关系和背景层次')
  const sceneRelations = readStringArray(value.sceneRelations ?? contentRecord.sceneRelations, 20, 240)
  return {
    version: 1,
    aspectRatio: readString(value.aspectRatio, 20) || '3:4',
    background,
    style,
    analysis,
    visualAnchors,
    sceneRelations,
    typographyNotes: readString(value.typographyNotes, 400),
    qualityNotes: readStringArray(value.qualityNotes, 12, 240),
    negativeHints: readStringArray(value.negativeHints, 12, 200),
    zones,
    texts,
    characters,
    elements,
    richnessTargets: richnessTargets.length > 0 ? richnessTargets : DEFAULT_RICHNESS_TARGETS,
    qualityGaps: qualityGaps.length > 0 ? qualityGaps : DEFAULT_QUALITY_GAPS,
  }
}

/** 读库清洗：结构不完整或损坏时直接丢弃，不影响旧项目。 */
export function sanitizeCoverSpec(value: unknown): CoverSpec | null {
  if (!isRecord(value)) return null
  try {
    return parseCoverSpec(value)
  } catch {
    return null
  }
}

/** 用当前封面文案同步结构规格里的标题文字；旧规格中的标签/副标题行已被解析阶段丢弃。 */
export function applyCoverSpecCopy(spec: CoverSpec, coverLines: LinkCoverLine[], fallbackTitle = ''): CoverSpec {
  const copyByRole = new Map<LinkCoverLineRole, string[]>()
  for (const line of coverLines) {
    if ((line.role as string) === 'subtitle') continue
    const text = line.text.trim()
    if (!text) continue
    const list = copyByRole.get(line.role) ?? []
    list.push(text)
    copyByRole.set(line.role, list)
  }
  if (!copyByRole.has('title') && fallbackTitle.trim()) copyByRole.set('title', [fallbackTitle.trim()])
  type CopyRole = 'title' | 'series' | 'badge'
  const topRoles: CopyRole[] = ['title', 'series', 'badge']
  const isTopRole = (role: CoverSpecTextRole): role is CopyRole => topRoles.includes(role as CopyRole)
  const combinedCopy = (role: CopyRole): string => {
    const values = copyByRole.get(role) ?? []
    if (role === 'title') return values.join('\n')
    return values[0] ?? ''
  }
  let changed = false
  const appliedRoles = new Set<CopyRole>()
  const titleBoxes = spec.texts.filter((item) => item.role === 'title').map((item) => item.box)
  const titleUnionBox = titleBoxes.length
    ? {
        x: Math.min(...titleBoxes.map((box) => box.x)),
        y: Math.min(...titleBoxes.map((box) => box.y)),
        width: Math.max(...titleBoxes.map((box) => box.x + box.width)) - Math.min(...titleBoxes.map((box) => box.x)),
        height: Math.max(...titleBoxes.map((box) => box.y + box.height)) - Math.min(...titleBoxes.map((box) => box.y)),
      }
    : null
  const texts: CoverSpecText[] = []
  for (const item of spec.texts) {
    if (item.role === 'badge' && !copyByRole.has('badge')) {
      changed = true
      continue
    }
    if (!isTopRole(item.role)) {
      texts.push(item)
      continue
    }
    const values = copyByRole.get(item.role)
    if (!values || values.length === 0) {
      texts.push(item)
      continue
    }
    // 原图可能把多行主标题拆成多条 title 文本；统一合并成一条多行标题，避免只渲染第一行。
    if (appliedRoles.has(item.role)) {
      changed = true
      continue
    }
    appliedRoles.add(item.role)
    const next = combinedCopy(item.role)
    const nextBox = item.role === 'title' && titleUnionBox ? titleUnionBox : item.box
    if (next !== item.text || nextBox !== item.box) {
      texts.push({ ...item, text: next, box: nextBox })
      changed = true
    } else {
      texts.push(item)
    }
  }
  const titleBox = spec.texts.find((item) => item.role === 'title')?.box ?? {
    x: 0.08,
    y: 0.03,
    width: 0.84,
    height: 0.1,
  }
  const titleColor = spec.texts.find((item) => item.role === 'title')?.color ?? '#1F1A16'
  for (const role of topRoles) {
    const values = copyByRole.get(role) ?? []
    if (values.length === 0) continue
    if (texts.some((item) => item.role === role)) continue
    const text = combinedCopy(role)
    if (!text) continue
    const flowBottom = Math.max(
      0,
      ...texts.filter((item) => isTopRole(item.role)).map((item) => item.box.y + item.box.height),
    )
    const y = Math.min(0.88, Math.max(titleBox.y, flowBottom + 0.006))
    const lineCount = role === 'title' ? Math.max(1, text.split(/\r?\n+/).filter(Boolean).length) : 1
    const height = role === 'title' ? 0.1 + 0.07 * Math.max(0, lineCount - 1) : 0.045
    texts.push({
      id: `text-${role}-1`,
      text,
      role,
      box: { x: titleBox.x, y, width: titleBox.width, height },
      orientation: 'horizontal',
      color: titleColor,
      fontStyle: role === 'title' ? 'kai' : 'song',
      align: 'center',
      weight: role === 'title' ? 'bold' : 'normal',
      required: true,
    })
    changed = true
  }
  return changed ? { ...spec, texts } : spec
}

/** 重新拆解失败时保留上一份可用规格，成功时替换。 */
export function resolveCoverSpecOnRun(previous: CoverSpec | null, produced: CoverSpec | null): CoverSpec | null {
  return produced ?? previous
}

/** 生图阶段只保留主标题文字框，避免副标题/系列/期数/印章等信息进入插画与骨架。 */
export function buildCoverVisualSpec(spec: CoverSpec): CoverSpec {
  return {
    ...spec,
    texts: spec.texts.filter((text) => text.role === 'title' && text.text.trim()),
  }
}

/** 收集规格里所有文字文案（含旧角色/副标题），供提示词和审核做泄露清洗与禁用词。 */
export function coverCopyTexts(spec: CoverSpec): string[] {
  return [
    ...new Set(
      spec.texts.flatMap((text) =>
        text.text
          .split(/\r?\n+/)
          .map((line) => line.trim())
          .filter(Boolean),
      ),
    ),
  ]
}

/** 封面规格摘要：备用于旧版字段和日志。 */
export function coverSpecSummary(spec: CoverSpec): string {
  const characterText = spec.characters
    .slice(0, 12)
    .map((character) => `${character.name}(${character.role})`)
    .join('、')
  const elementText = spec.elements
    .slice(0, 12)
    .map((element) => element.label)
    .join('、')
  return [
    `画风：${spec.style.artStyle}`,
    `背景：${spec.background}`,
    characterText ? `人物 ${spec.characters.length} 个：${characterText}` : '无人物',
    elementText ? `元素 ${spec.elements.length} 项：${elementText}` : '',
  ]
    .filter(Boolean)
    .join('；')
    .slice(0, 1000)
}
