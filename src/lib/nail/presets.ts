/** 美甲工作台的平台规格、甲型/长度选项与槽位定义。 */

import type { NailLanguage, NailPlatform, NailSlot, NailSlotKind, NailSpec } from './types.ts'

export interface NailPlatformPreset {
  id: NailPlatform
  label: string
  outputWidth: number
  outputHeight: number
  /** 图片接口兼容的请求尺寸，和输出比例一致 */
  requestSize: string
}

export const NAIL_PLATFORMS: NailPlatformPreset[] = [
  {
    id: 'tiktok',
    label: 'TikTok Shop',
    outputWidth: 1080,
    outputHeight: 1080,
    requestSize: '1024x1024',
  },
  {
    id: 'etsy',
    label: 'Etsy',
    outputWidth: 1080,
    outputHeight: 1080,
    requestSize: '1024x1024',
  },
  {
    id: 'shopify',
    label: 'Shopify',
    outputWidth: 1080,
    outputHeight: 1080,
    requestSize: '1024x1024',
  },
]

export function nailPlatformPreset(id: NailPlatform): NailPlatformPreset {
  return NAIL_PLATFORMS.find((item) => item.id === id) ?? (NAIL_PLATFORMS[0] as NailPlatformPreset)
}

export interface NailOption {
  value: string
  label: string
}

export const NAIL_SHAPES: NailOption[] = [
  { value: 'square', label: '方形' },
  { value: 'squoval', label: '方圆' },
  { value: 'oval', label: '椭圆' },
  { value: 'almond', label: '杏仁' },
  { value: 'coffin', label: '梯形' },
  { value: 'stiletto', label: '尖形' },
]

export const NAIL_LENGTHS: NailOption[] = [
  { value: 'short', label: '短款' },
  { value: 'medium', label: '中长' },
  { value: 'long', label: '长款' },
  { value: 'extra-long', label: '超长' },
]

export const NAIL_SIZE_SYSTEMS: NailOption[] = [
  { value: 'XS', label: 'XS' },
  { value: 'S', label: 'S' },
  { value: 'M', label: 'M' },
  { value: 'L', label: 'L' },
  { value: 'custom', label: '定制尺寸' },
]

export const DEFAULT_NAIL_SPEC: NailSpec = {
  shape: 'almond',
  length: 'medium',
  sizeSystem: 'S',
  sizes: '',
  palette: '',
  style: '',
  decorations: '',
  notes: '',
}

export const LISTING_BASE_SLOTS: NailSlot[] = ['hero', 'hand', 'lifestyle', 'detail', 'size-guide', 'apply-guide']

export const PREVIEW_SLOTS: NailSlot[] = ['preview-full', 'preview-close', 'spec-card']

export interface NailSlotMeta {
  title: string
  kind: NailSlotKind
  /** 合成卡需要的画布输出尺寸；AI 槽位使用平台规格或源图比例 */
  defaultWidth: number
  defaultHeight: number
}

export const NAIL_SLOT_META: Record<NailSlot, NailSlotMeta> = {
  hero: { title: '白底主图', kind: 'ai', defaultWidth: 1080, defaultHeight: 1080 },
  hand: { title: '手模佩戴图', kind: 'ai', defaultWidth: 1080, defaultHeight: 1080 },
  lifestyle: { title: '生活场景图', kind: 'ai', defaultWidth: 1080, defaultHeight: 1080 },
  detail: { title: '细节特写图', kind: 'ai', defaultWidth: 1080, defaultHeight: 1080 },
  'size-guide': { title: '尺寸/甲型卡', kind: 'composite', defaultWidth: 1080, defaultHeight: 1080 },
  'apply-guide': { title: '粘贴步骤卡', kind: 'composite', defaultWidth: 1080, defaultHeight: 1080 },
  'brand-card': { title: '品牌包装卡', kind: 'composite', defaultWidth: 1080, defaultHeight: 1080 },
  'preview-full': { title: '整手佩戴预览', kind: 'ai', defaultWidth: 1080, defaultHeight: 1350 },
  'preview-close': { title: '局部特写预览', kind: 'ai', defaultWidth: 1080, defaultHeight: 1350 },
  'spec-card': { title: '定制规格卡', kind: 'composite', defaultWidth: 1080, defaultHeight: 1350 },
}

export function nailSlotsForMode(mode: 'listing' | 'preview', includeBrandCard = false): NailSlot[] {
  if (mode === 'preview') return [...PREVIEW_SLOTS]
  return includeBrandCard ? [...LISTING_BASE_SLOTS, 'brand-card'] : [...LISTING_BASE_SLOTS]
}

export function optionLabel(options: NailOption[], value: string): string {
  return options.find((item) => item.value === value)?.label ?? value
}

export function nailShapeLabel(value: string): string {
  return optionLabel(NAIL_SHAPES, value)
}

export function nailLengthLabel(value: string): string {
  return optionLabel(NAIL_LENGTHS, value)
}

export function nailSizeSystemLabel(value: string): string {
  return optionLabel(NAIL_SIZE_SYSTEMS, value)
}

export function nailLanguageTag(language: NailLanguage): 'EN' | '中文' {
  return language === 'en' ? 'EN' : '中文'
}
