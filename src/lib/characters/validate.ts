import type { CharacterCard, CharacterColor, CharacterDraft } from './types'
import {
  CARD_SCHEMA_VERSION,
  MAX_LOCKS,
  MAX_PALETTE,
  MAX_REFERENCES,
  MAX_TAGS,
  NAME_MAX_LENGTH,
  STYLE_MAX_LENGTH,
} from './types'

const HEX_PATTERN = /^#[0-9a-f]{6}$/i

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function readString(value: unknown, maxLength: number): string {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : ''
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

function readPalette(value: unknown): CharacterColor[] {
  if (!Array.isArray(value)) return []

  const palette: CharacterColor[] = []
  for (const item of value) {
    if (!isRecord(item)) continue

    const hex = readHex(item.hex)
    if (!hex) continue

    palette.push({
      id: readString(item.id, 64) || crypto.randomUUID(),
      name: readString(item.name, 24) || '颜色',
      hex,
    })
    if (palette.length >= MAX_PALETTE) break
  }

  return palette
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
  if (draft.tags.length > MAX_TAGS) errors.push(`标签最多 ${MAX_TAGS} 个`)
  if (draft.style.length > STYLE_MAX_LENGTH) errors.push(`画风最多 ${STYLE_MAX_LENGTH} 字`)
  if (referenceCount > MAX_REFERENCES) errors.push(`参考图最多 ${MAX_REFERENCES} 张`)

  for (const color of draft.palette) {
    if (!HEX_PATTERN.test(color.hex)) {
      errors.push(`配色「${color.name || '未命名'}」需要 #RRGGBB 格式`)
    }
  }

  return errors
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
    palette: readPalette(value.palette),
    outfit: readString(value.outfit, 200),
    markers: readString(value.markers, 160),
    lineStyle: readString(value.lineStyle, 160),
    style: readString(value.style, STYLE_MAX_LENGTH),
    locks: readStringArray(value.locks, MAX_LOCKS, 40),
    flexible: readString(value.flexible, 120),
    notes: readString(value.notes, 500),
    tags: readStringArray(value.tags, MAX_TAGS, 24),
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
