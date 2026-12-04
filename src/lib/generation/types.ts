/** 生图参数的共享类型：角色卡和漫画项目都用同一套默认值与清洗规则。 */

export type SeedMode = 'random' | 'fixed'
export type ConsistencyMode = 'off' | 'score' | 'auto-retry'

export interface ConsistencyOptions {
  mode: ConsistencyMode
  /** 0-100，候选图低于该分数时触发重试 */
  threshold: number
  /** 只对当前这一轮生效，最多重试次数 */
  maxRetries: number
}

export interface GenerationOptions {
  negativePrompt: string
  seedMode: SeedMode
  seed: number | null
  consistency: ConsistencyOptions
}

export const DEFAULT_NEGATIVE_PROMPT =
  '多余人物、重复人物、文字、字母、数字、对话气泡、水印、签名、畸形肢体、多余手指。'

export const DEFAULT_GENERATION_OPTIONS: GenerationOptions = {
  negativePrompt: DEFAULT_NEGATIVE_PROMPT,
  seedMode: 'random',
  seed: null,
  consistency: {
    mode: 'auto-retry',
    threshold: 80,
    maxRetries: 1,
  },
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}

function readString(value: unknown, fallback: string, maxLength: number): string {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : fallback
}

function readMode(value: unknown): ConsistencyMode {
  return value === 'off' || value === 'score' || value === 'auto-retry' ? value : 'auto-retry'
}

function readSeedMode(value: unknown): SeedMode {
  return value === 'fixed' ? 'fixed' : 'random'
}

function readNumber(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null
  return Math.max(0, Math.min(2 ** 32 - 1, Math.trunc(value)))
}

function readThreshold(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 80
  return Math.max(0, Math.min(100, Math.round(value)))
}

function readRetries(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 1
  return Math.max(0, Math.min(3, Math.trunc(value)))
}

/** 读取草稿/角色卡时补齐老数据，任何坏字段都回退默认值。 */
export function sanitizeGenerationOptions(raw: unknown): GenerationOptions {
  const record = asRecord(raw)
  const consistency = asRecord(record?.consistency)
  return {
    negativePrompt: readString(record?.negativePrompt, DEFAULT_NEGATIVE_PROMPT, 600),
    seedMode: readSeedMode(record?.seedMode),
    seed: readNumber(record?.seed),
    consistency: {
      mode: readMode(consistency?.mode),
      threshold: readThreshold(consistency?.threshold),
      maxRetries: readRetries(consistency?.maxRetries),
    },
  }
}

/** 本轮实际使用的 seed；random 或未设置时返回 undefined，表示交给端点随机。 */
export function resolveSeed(options: GenerationOptions): number | undefined {
  if (options.seedMode === 'fixed' && options.seed !== null) return options.seed
  return undefined
}

/** 重试时换一个 seed，避免固定 seed 把同一张图反复生成。 */
export function nextSeed(options: GenerationOptions): number | undefined {
  if (options.seedMode !== 'fixed') return undefined
  const base = options.seed ?? Math.floor(Math.random() * 2 ** 31)
  return (base + 1) % 2 ** 32
}
