/** 独立生图的表单类型、默认值与归一化规则；不依赖 DOM，可直接被 Node 测试引用。 */

import type { SeedMode } from '../generation/types.ts'
import type { ImageBackground, ImageOutputFormat } from '../openai/types.ts'

export const DRAW_SIZES = ['1024x1024', '1536x1024', '1024x1536'] as const
export type DrawSize = (typeof DRAW_SIZES)[number]

export const DRAW_QUALITIES = ['high', 'medium', 'low', 'auto'] as const
export type DrawQuality = (typeof DRAW_QUALITIES)[number]

export const DRAW_OUTPUT_FORMATS = ['png', 'jpeg', 'webp'] as const
export const DRAW_BACKGROUNDS = ['auto', 'transparent', 'opaque'] as const

export const MAX_DRAW_REFERENCES = 3
export const MAX_DRAW_COUNT = 4

export interface DrawForm {
  prompt: string
  negativePrompt: string
  size: DrawSize
  quality: DrawQuality
  count: number
  outputFormat: ImageOutputFormat
  background: ImageBackground
  seedMode: SeedMode
  seed: number | null
}

/** 历史记录里保存的出图参数，不含提示词与负向词。 */
export interface DrawParams {
  size: DrawSize
  quality: DrawQuality
  count: number
  outputFormat: ImageOutputFormat
  background: ImageBackground
  seedMode: SeedMode
}

/** 参考图在内存里的完整形态：请求用 dataUrl，历史落库用 blob。 */
export interface DrawReference {
  id: string
  name: string
  blob: Blob
  dataUrl: string
  width: number
  height: number
}

export const DEFAULT_DRAW_FORM: DrawForm = {
  prompt: '',
  negativePrompt: '',
  size: '1024x1024',
  quality: 'high',
  count: 1,
  outputFormat: 'png',
  background: 'auto',
  seedMode: 'random',
  seed: null,
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}

function readText(value: unknown, fallback: string, maxLength: number): string {
  return typeof value === 'string' ? value.slice(0, maxLength) : fallback
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value) ? (value as T) : fallback
}

function readSeed(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null
  return Math.max(0, Math.min(2 ** 32 - 1, Math.trunc(value)))
}

function readCount(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return DEFAULT_DRAW_FORM.count
  return Math.max(1, Math.min(MAX_DRAW_COUNT, Math.trunc(value)))
}

/** 读取 localStorage 或旧记录时补齐字段；透明背景不能配 JPEG。 */
export function normalizeDrawForm(raw: unknown): DrawForm {
  const record = asRecord(raw)
  const outputFormat = oneOf(record?.outputFormat, DRAW_OUTPUT_FORMATS, DEFAULT_DRAW_FORM.outputFormat)
  const background = oneOf(record?.background, DRAW_BACKGROUNDS, DEFAULT_DRAW_FORM.background)

  return {
    prompt: readText(record?.prompt, DEFAULT_DRAW_FORM.prompt, 4000),
    negativePrompt: readText(record?.negativePrompt, DEFAULT_DRAW_FORM.negativePrompt, 2000),
    size: oneOf(record?.size, DRAW_SIZES, DEFAULT_DRAW_FORM.size),
    quality: oneOf(record?.quality, DRAW_QUALITIES, DEFAULT_DRAW_FORM.quality),
    count: readCount(record?.count),
    outputFormat: background === 'transparent' && outputFormat === 'jpeg' ? 'png' : outputFormat,
    background,
    seedMode: record?.seedMode === 'fixed' ? 'fixed' : 'random',
    seed: readSeed(record?.seed),
  }
}

export function createDrawParams(form: DrawForm): DrawParams {
  const normalized = normalizeDrawForm(form)
  return {
    size: normalized.size,
    quality: normalized.quality,
    count: normalized.count,
    outputFormat: normalized.outputFormat,
    background: normalized.background,
    seedMode: normalized.seedMode,
  }
}
