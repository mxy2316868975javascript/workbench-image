/** 美甲垂直工作台：项目、计划、槽位与导出类型。 */

import type { NailConcept } from './concept.ts'

export type NailMode = 'listing' | 'preview'

export type NailPlatform = 'tiktok' | 'etsy' | 'shopify'

export type NailLanguage = 'en' | 'zh'

export type NailSlot =
  | 'hero'
  | 'full-set'
  | 'hand'
  | 'lifestyle'
  | 'detail'
  | 'light-change'
  | 'size-guide'
  | 'apply-guide'
  | 'whats-included'
  | 'brand-card'
  | 'preview-full'
  | 'preview-close'
  | 'spec-card'

export type NailSlotKind = 'ai' | 'composite'

export type NailPlanStatus = 'pending' | 'generating' | 'done' | 'error'

export type NailImageKind = 'source' | 'generated' | 'composite'

/** 图片模型请求里的参考图角色；上传素材全部可选，允许无参考图文字出图。 */
export type NailReferenceRole = 'design' | 'hand'

/** 源图用 design / hand 作为槽位；生成图与合成图使用 NailSlot。 */
export type NailImageSlot = NailSlot | 'design' | 'hand'

export interface NailSpec {
  /** square / squoval / oval / almond / coffin / stiletto */
  shape: string
  /** short / medium / long / extra-long */
  length: string
  /** XS / S / M / L / custom */
  sizeSystem: string
  /** 用户填写的五指尺寸或补充尺码说明 */
  sizes: string
  palette: string
  style: string
  decorations: string
  notes: string
}

export interface NailCopy {
  title: string
  description: string
  tags: string[]
}

export interface NailPlan {
  index: number
  slot: NailSlot
  kind: NailSlotKind
  title: string
  prompt: string
  /** 导出目标尺寸 */
  width: number
  height: number
  /** 图片接口请求尺寸；合成卡为输出尺寸 */
  requestSize: string
  selected: boolean
  status: NailPlanStatus
  error?: string | null
}

export interface NailSourceSize {
  width: number
  height: number
}

/** 批次归属：一款独立子项目在批次里的序号与批次名。 */
export interface NailBatchInfo {
  id: string
  name: string
  index: number
  size: number
  createdAt: string
}

export interface NailDraft {
  id: string
  mode: NailMode
  name: string
  brand: string
  sku: string
  platform: NailPlatform
  language: NailLanguage
  spec: NailSpec
  /** 用户填写的款式描述，或 AI 款式解析的摘要 */
  designPrompt: string
  copy: NailCopy
  designImageIds: string[]
  handImageId: string | null
  /** 按图片 id 记录源图尺寸，用于 preview 模式按手部照片比例出图 */
  sourceSizes: Record<string, NailSourceSize>
  includeBrandCard: boolean
  /** LLM 构思的设计概念；锁款出图，空表示自由文本或参考图模式 */
  concept: NailConcept | null
  batch: NailBatchInfo | null
  plans: NailPlan[]
  createdAt: string
  updatedAt: string
}
