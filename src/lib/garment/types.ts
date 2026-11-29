/**
 * 服装拆解领域类型：上装/外套的结构化拆解、部件出图与变体重绘。
 * 与反推/配图模块解耦，只共用主生图任务与图片存储。
 */
import type { GenParams } from '../types'

export interface GarmentSettings {
  baseUrl: string
  apiKey: string
  model: string
}

/** 服装拆解专用端点：视觉拆解与变体文案共用，不参与生图 */
export const DEFAULT_GARMENT_SETTINGS: GarmentSettings = {
  baseUrl: import.meta.env.VITE_GARMENT_BASE_URL || '/api/relay-garment/v1',
  apiKey: import.meta.env.DEV ? (import.meta.env.VITE_GARMENT_API_KEY ?? '') : '',
  model: import.meta.env.VITE_GARMENT_MODEL || '',
}

export type GarmentCategory = 'tshirt' | 'shirt' | 'knit' | 'hoodie' | 'jacket' | 'coat'

/** 证据等级：可见 / 多图推定 / 结构假设 */
export type GarmentEvidence = 'visible' | 'inferred' | 'assumed'

export type GarmentSourceView = 'front' | 'back' | 'detail' | 'other'

export type GarmentGenerationStatus = 'idle' | 'generating' | 'done' | 'failed'

export type GarmentAnalysisStatus = 'idle' | 'analyzing' | 'ready' | 'failed'

export interface GarmentSource {
  id: string
  blob: Blob
  thumb: Blob
  view: GarmentSourceView
  name: string
}

export interface GarmentColor {
  name: string
  hex: string
  /** 覆盖面积描述，例如「主色，约 80%」 */
  area: string
}

export interface GarmentSpec {
  category: GarmentCategory
  /** 品类判断依据，或最接近的品类说明 */
  categoryNote: string
  silhouette: string
  fit: string
  length: string
  collar: string
  sleeves: string
  cuffs: string
  placket: string
  pockets: string
  hem: string
  seams: string[]
  lining: string
  /** 面料候选，不给成分百分比 */
  fabrics: string[]
  weight: string
  stretch: string
  sheen: string
  crafts: string[]
  trims: string[]
  colors: GarmentColor[]
  pattern: string
  /** 可见的品牌/文字标识，只记位置和类型，不用于生成 */
  brandMarks: string[]
  /** 图片无法确认的信息，必须人工复核 */
  unknowns: string[]
  summary: string
}

export interface GarmentPart {
  id: string
  name: string
  /** 英文部件名，生成 Prompt 使用 */
  nameEn: string
  role: string
  evidence: GarmentEvidence
  enabled: boolean
  prompt: string
  status: GarmentGenerationStatus
  taskId?: string
  imageIds: string[]
  error?: string
}

export type GarmentVariantPreset = 'color' | 'fabric' | 'detail' | 'silhouette'

export interface GarmentVariantChange {
  field: string
  from: string
  to: string
}

export interface GarmentVariant {
  id: string
  name: string
  preset: GarmentVariantPreset
  changes: GarmentVariantChange[]
  prompt: string
  status: GarmentGenerationStatus
  taskId?: string
  imageIds: string[]
  error?: string
}

export interface GarmentSheet {
  blob: Blob
  width: number
  height: number
  createdAt: number
}

export interface GarmentProject {
  version: 1
  id: string
  title: string
  sources: GarmentSource[]
  spec?: GarmentSpec
  parts: GarmentPart[]
  variants: GarmentVariant[]
  analysisStatus: GarmentAnalysisStatus
  analysisError?: string
  analysisWarning?: string
  sheet?: GarmentSheet
  params: GenParams
  createdAt: number
  updatedAt: number
}

/** 视觉模型返回的拆解结果，落库前由 spec.ts 归一化 */
export interface GarmentAnalysisResult {
  spec: GarmentSpec
  parts: GarmentPart[]
  warnings: string[]
}
