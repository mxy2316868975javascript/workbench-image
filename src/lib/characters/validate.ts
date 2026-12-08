import { sanitizeGenerationOptions } from '../generation/types.ts'
import { createEmptyPersona, inferColorRole } from './assets.ts'
import type {
  CharacterAsset,
  CharacterAssetKind,
  CharacterCard,
  CharacterColor,
  CharacterColorRole,
  CharacterDraft,
  CharacterPersona,
  CharacterShot,
  CharacterShotPromptMode,
  CharacterShotView,
} from './types'
import {
  ACTING_MAX_LENGTH,
  ASSET_DESC_MAX,
  ASSET_NAME_MAX,
  BOUNDARY_MAX,
  CARD_SCHEMA_VERSION,
  DEFAULT_SHOT_SIZE,
  MAX_BOUNDARIES,
  MAX_EXPRESSIONS,
  MAX_LOCKS,
  MAX_PALETTE,
  MAX_POSES,
  MAX_REFERENCES,
  MAX_SHOTS,
  MAX_TAGS,
  NAME_MAX_LENGTH,
  PERSONA_BACKGROUND_MAX,
  PERSONA_TEXT_MAX,
  SHOT_NEGATIVE_MAX_LENGTH,
  SHOT_PROMPT_MAX_LENGTH,
  STYLE_MAX_LENGTH,
} from './types.ts'

const HEX_PATTERN = /^#[0-9a-f]{6}$/i
const SHOT_SIZE_PATTERN = /^\d{3,4}x\d{3,4}$/

export function isValidShotSize(value: string): boolean {
  return SHOT_SIZE_PATTERN.test(value.trim())
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function readString(value: unknown, maxLength: number): string {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : ''
}

function readNullableString(value: unknown, maxLength: number): string | null {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : null
}

function readSeed(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null
  return Math.max(0, Math.min(2 ** 32 - 1, Math.trunc(value)))
}

function readCandidateCount(value: unknown): 1 | 2 | 4 {
  return value === 2 || value === 4 ? value : 1
}

function readPromptMode(value: unknown): CharacterShotPromptMode {
  return value === 'full' ? 'full' : 'legacy'
}

function readView(value: unknown): CharacterShotView | null {
  return value === 'front' || value === 'side' || value === 'back' ? value : null
}

function readNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

function readTimestamp(value: unknown): number {
  const parsed = readNumber(value, 0)
  return parsed > 0 ? parsed : Date.now()
}

function dedupe(values: string[]): string[] {
  return [...new Set(values)]
}

function readStringArray(value: unknown, maxItems: number, maxLength: number): string[] {
  if (!Array.isArray(value)) return []

  const result = value
    .filter((item): item is string => typeof item === 'string')
    .map((item) => item.trim().slice(0, maxLength))
    .filter(Boolean)

  return dedupe(result).slice(0, maxItems)
}

function readHex(value: unknown): string | null {
  if (typeof value !== 'string') return null

  const trimmed = value.trim().toLowerCase()
  const withHash = trimmed.startsWith('#') ? trimmed : `#${trimmed}`
  return HEX_PATTERN.test(withHash) ? withHash : null
}

function readColorRole(value: unknown, name: string): CharacterColorRole {
  return value === 'primary' || value === 'secondary' || value === 'accent' ? value : inferColorRole(name)
}

/** 读取色板；缺 role 的旧卡按部位名称推断，hex 非法直接丢弃。 */
export function sanitizePalette(value: unknown): CharacterColor[] {
  if (!Array.isArray(value)) return []

  const palette: CharacterColor[] = []
  for (const item of value) {
    if (!isRecord(item)) continue

    const hex = readHex(item.hex)
    if (!hex) continue

    const name = readString(item.name, 24) || '颜色'
    palette.push({
      id: readString(item.id, 64) || crypto.randomUUID(),
      name,
      role: readColorRole(item.role, name),
      hex,
    })
    if (palette.length >= MAX_PALETTE) break
  }

  return palette
}

export function sanitizePersona(value: unknown): CharacterPersona {
  if (!isRecord(value)) return createEmptyPersona()

  return {
    personality: readString(value.personality, PERSONA_TEXT_MAX),
    voice: readString(value.voice, PERSONA_TEXT_MAX),
    background: readString(value.background, PERSONA_BACKGROUND_MAX),
    boundaries: readStringArray(value.boundaries, MAX_BOUNDARIES, BOUNDARY_MAX),
  }
}

/** 读取表情/动作槽位；缺 id 自动补，重名 id 丢弃，无法命名的条目跳过。 */
export function sanitizeAssets(value: unknown, kind: CharacterAssetKind): CharacterAsset[] {
  if (!Array.isArray(value)) return []

  const max = kind === 'expression' ? MAX_EXPRESSIONS : MAX_POSES
  const seen = new Set<string>()
  const assets: CharacterAsset[] = []
  for (const item of value) {
    if (!isRecord(item)) continue

    const name = readString(item.name, ASSET_NAME_MAX)
    if (!name) continue

    const id = readString(item.id, 64) || crypto.randomUUID()
    if (seen.has(id)) continue
    seen.add(id)

    assets.push({
      id,
      name,
      description: readString(item.description, ASSET_DESC_MAX),
      imageId: readString(item.imageId, 64) || null,
    })
    if (assets.length >= max) break
  }

  return assets
}

/** 校验表情/动作槽位；名称必填、id 不重复、描述不超长。 */
function validateAssets(assets: CharacterAsset[], kind: CharacterAssetKind, errors: string[]): void {
  const label = kind === 'expression' ? '表情' : '动作'
  const max = kind === 'expression' ? MAX_EXPRESSIONS : MAX_POSES
  if (assets.length > max) errors.push(`${label}最多 ${max} 个`)

  const seen = new Set<string>()
  for (const [index, asset] of assets.entries()) {
    if (!asset.id || seen.has(asset.id)) errors.push(`第 ${index + 1} 个${label} id 重复或为空`)
    seen.add(asset.id)
    if (!asset.name.trim()) errors.push(`第 ${index + 1} 个${label}缺少名称`)
    if (asset.name.length > ASSET_NAME_MAX) errors.push(`第 ${index + 1} 个${label}名称最多 ${ASSET_NAME_MAX} 字`)
    if (asset.description.length > ASSET_DESC_MAX) {
      errors.push(`第 ${index + 1} 个${label}描述最多 ${ASSET_DESC_MAX} 字`)
    }
  }
}

/** 校验表单草稿；normalizeDraft 之后调用。 */
export function validateDraft(draft: CharacterDraft, referenceCount: number): string[] {
  const errors: string[] = []

  if (!draft.name) {
    errors.push('名称必填')
  } else if (draft.name.length > NAME_MAX_LENGTH) {
    errors.push(`名称最多 ${NAME_MAX_LENGTH} 字`)
  }

  if (draft.palette.length > MAX_PALETTE) errors.push(`配色最多 ${MAX_PALETTE} 组`)
  if (draft.locks.length > MAX_LOCKS) errors.push(`禁改项最多 ${MAX_LOCKS} 条`)
  if ((draft.acting ?? '').length > ACTING_MAX_LENGTH) errors.push(`表演规则最多 ${ACTING_MAX_LENGTH} 字`)
  if (draft.tags.length > MAX_TAGS) errors.push(`标签最多 ${MAX_TAGS} 个`)
  if (draft.style.length > STYLE_MAX_LENGTH) errors.push(`画风最多 ${STYLE_MAX_LENGTH} 字`)
  if (referenceCount > MAX_REFERENCES) errors.push(`参考图最多 ${MAX_REFERENCES} 张`)
  if (draft.shots.length > MAX_SHOTS) errors.push(`镜头最多 ${MAX_SHOTS} 个`)

  const persona = draft.persona ?? createEmptyPersona()
  if (persona.personality.length > PERSONA_TEXT_MAX) errors.push(`性格最多 ${PERSONA_TEXT_MAX} 字`)
  if (persona.voice.length > PERSONA_TEXT_MAX) errors.push(`语气最多 ${PERSONA_TEXT_MAX} 字`)
  if (persona.background.length > PERSONA_BACKGROUND_MAX) {
    errors.push(`身份与世界观最多 ${PERSONA_BACKGROUND_MAX} 字`)
  }
  if (persona.boundaries.length > MAX_BOUNDARIES) errors.push(`内容边界最多 ${MAX_BOUNDARIES} 条`)
  if (persona.boundaries.some((item) => item.length > BOUNDARY_MAX)) {
    errors.push(`每条内容边界最多 ${BOUNDARY_MAX} 字`)
  }

  validateAssets(draft.expressions ?? [], 'expression', errors)
  validateAssets(draft.poses ?? [], 'pose', errors)

  if (draft.shots.filter((shot) => shot.role === 'cover').length > 1) {
    errors.push('只能有一个封面镜头')
  }

  const seenViews = new Set<string>()
  for (const [index, shot] of draft.shots.entries()) {
    if (shot.view) {
      if (seenViews.has(shot.view)) errors.push(`三视图「${shot.view}」重复`)
      seenViews.add(shot.view)
      if (shot.role === 'cover') errors.push(`第 ${index + 1} 个镜头是三视图，不能设为封面`)
    }
    if (!shot.prompt) errors.push(`第 ${index + 1} 个镜头缺少提示词`)
    if (shot.prompt.length > SHOT_PROMPT_MAX_LENGTH) {
      errors.push(`第 ${index + 1} 个镜头提示词最多 ${SHOT_PROMPT_MAX_LENGTH} 字`)
    }
    if (shot.negativePrompt !== null && shot.negativePrompt.length > SHOT_NEGATIVE_MAX_LENGTH) {
      errors.push(`第 ${index + 1} 个镜头负向词最多 ${SHOT_NEGATIVE_MAX_LENGTH} 字`)
    }
    if (shot.seed !== null && (!Number.isInteger(shot.seed) || shot.seed < 0)) {
      errors.push(`第 ${index + 1} 个镜头 seed 需要非负整数`)
    }
    if (shot.candidateCount !== 1 && shot.candidateCount !== 2 && shot.candidateCount !== 4) {
      errors.push(`第 ${index + 1} 个镜头候选数需要是 1、2 或 4`)
    }
    if (!SHOT_SIZE_PATTERN.test(shot.size)) errors.push(`第 ${index + 1} 个镜头尺寸需要 宽x高`)
  }

  for (const color of draft.palette) {
    if (!HEX_PATTERN.test(color.hex)) {
      errors.push(`配色「${color.name || '未命名'}」需要 #RRGGBB 格式`)
    }
  }

  return errors
}

function readShots(value: unknown): CharacterShot[] {
  if (!Array.isArray(value)) return []

  const shots: CharacterShot[] = []
  for (const [index, item] of value.entries()) {
    if (!isRecord(item)) continue

    const prompt = readString(item.prompt, SHOT_PROMPT_MAX_LENGTH)
    if (!prompt) continue

    const rawSize = readString(item.size, 16)
    const view = readView(item.view)
    shots.push({
      id: readString(item.id, 64) || crypto.randomUUID(),
      purpose: readString(item.purpose, 40) || `镜头 ${index + 1}`,
      prompt,
      promptMode: readPromptMode(item.promptMode),
      negativePrompt: readNullableString(item.negativePrompt, SHOT_NEGATIVE_MAX_LENGTH),
      size: SHOT_SIZE_PATTERN.test(rawSize) ? rawSize : DEFAULT_SHOT_SIZE,
      seed: readSeed(item.seed),
      role: view ? 'reference' : item.role === 'cover' ? 'cover' : 'reference',
      referenceIds: readStringArray(item.referenceIds, 3, 64),
      candidateCount: readCandidateCount(item.candidateCount),
      view,
    })
    if (shots.length >= MAX_SHOTS) break
  }

  let sawCover = false
  for (const shot of shots) {
    if (shot.role !== 'cover') continue
    if (!sawCover) {
      sawCover = true
    } else {
      shot.role = 'reference'
    }
  }
  const first = shots.find((shot) => !shot.view)
  if (!sawCover && first) first.role = 'cover'

  return shots
}

/**
 * 读取时把 IndexedDB 里的旧记录修成完整结构。
 * 缺字段、类型不对、名称或 id 为空的记录直接丢弃。
 */
export function sanitizeCard(value: unknown): CharacterCard | null {
  if (!isRecord(value)) return null

  const id = readString(value.id, 64)
  const name = readString(value.name, NAME_MAX_LENGTH)
  if (!id || !name) return null

  const createdAt = readTimestamp(value.createdAt)
  const updatedAt = Math.max(readTimestamp(value.updatedAt), createdAt)

  return {
    id,
    name,
    nameLower: name.toLowerCase(),
    species: readString(value.species, 80),
    proportion: readString(value.proportion, 120),
    face: readString(value.face, 200),
    palette: sanitizePalette(value.palette),
    outfit: readString(value.outfit, 200),
    markers: readString(value.markers, 160),
    lineStyle: readString(value.lineStyle, 160),
    style: readString(value.style, STYLE_MAX_LENGTH),
    locks: readStringArray(value.locks, MAX_LOCKS, 40),
    flexible: readString(value.flexible, 120),
    acting: readString(value.acting, ACTING_MAX_LENGTH),
    notes: readString(value.notes, 500),
    tags: readStringArray(value.tags, MAX_TAGS, 24),
    persona: sanitizePersona(value.persona),
    expressions: sanitizeAssets(value.expressions, 'expression'),
    poses: sanitizeAssets(value.poses, 'pose'),
    shots: readShots(value.shots),
    generation: sanitizeGenerationOptions(value.generation),
    threeViewsInitialized: value.threeViewsInitialized === true,
    coverImageId: typeof value.coverImageId === 'string' && value.coverImageId ? value.coverImageId : null,
    referenceImageIds: readStringArray(value.referenceImageIds, MAX_REFERENCES, 64),
    favorite: value.favorite === true,
    archived: value.archived === 1 || value.archived === true ? 1 : 0,
    revision: Math.max(1, Math.floor(readNumber(value.revision, 1))),
    schemaVersion: CARD_SCHEMA_VERSION,
    createdAt,
    updatedAt,
  }
}
