/** IP 参考图：从角色卡/三视图/表情/姿势/服装里最多取 3 张，缺失的直接跳过。 */

import { getCharacterImage } from '@/lib/characters/repo'
import { blobToDataUrl } from '@/lib/image-data'
import type { ReferenceImage } from '@/lib/openai/types'
import { MAX_REFERENCE_IMAGES } from '../constants.ts'
import type { IPProfile } from '../types.ts'

export type ReferenceKind = 'threeView' | 'expression' | 'pose' | 'outfit'

export interface ReferenceSlot {
  id: string
  kind: ReferenceKind
  label: string
}

export type ReferenceLoader = (id: string) => Promise<string | null>

/** 优先级：三视图 → 表情 → 姿势 → 服装；同一张图只保留一次。 */
export function collectReferenceSlots(profile: IPProfile | null | undefined): ReferenceSlot[] {
  if (!profile) return []
  const slots: ReferenceSlot[] = []
  const seen = new Set<string>()

  const push = (id: string, kind: ReferenceKind, label: string) => {
    const value = id.trim()
    if (!value || seen.has(value) || slots.length >= MAX_REFERENCE_IMAGES) return
    seen.add(value)
    slots.push({ id: value, kind, label })
  }

  profile.threeViewIds.forEach((id, index) => {
    push(id, 'threeView', `三视图 ${index + 1}`)
  })
  profile.expressions.forEach((asset, index) => {
    push(asset.fileId || asset.id, 'expression', asset.name || `表情 ${index + 1}`)
  })
  profile.poses.forEach((asset, index) => {
    push(asset.fileId || asset.id, 'pose', asset.name || `姿势 ${index + 1}`)
  })
  profile.outfits.forEach((asset, index) => {
    push(asset.fileId || asset.id, 'outfit', asset.name || `服装 ${index + 1}`)
  })

  return slots
}

function mimeOf(dataUrl: string): string | undefined {
  const match = /^data:([^;,]+)/.exec(dataUrl)
  return match?.[1]
}

async function loadCharacterReferenceImage(id: string): Promise<string | null> {
  try {
    const record = await getCharacterImage(id)
    return record ? await blobToDataUrl(record.blob) : null
  } catch {
    return null
  }
}

export interface ResolvedReferences {
  references: ReferenceImage[]
  /** 缺失的槽位，用于 UI 提示 */
  missing: string[]
}

export async function resolveIpReferences(
  profile: IPProfile | null | undefined,
  loader: ReferenceLoader = loadCharacterReferenceImage,
): Promise<ResolvedReferences> {
  const slots = collectReferenceSlots(profile)
  const references: ReferenceImage[] = []
  const missing: string[] = []

  for (const [index, slot] of slots.entries()) {
    const dataUrl = await loader(slot.id)
    if (!dataUrl) {
      missing.push(`${slot.label}（${slot.id}）`)
      continue
    }
    references.push({
      dataUrl,
      name: `ip-${slot.kind}-${index + 1}.webp`,
      mimeType: mimeOf(dataUrl),
    })
  }

  return { references, missing }
}

/** 给 UI 的一句提示；参考图齐全时返回 null。 */
export function missingReferenceHint(profile: IPProfile | null | undefined, missing: string[]): string | null {
  if (!profile) return '未选择 IP 角色，生图只使用画面脚本。'
  if (missing.length === 0) return null
  return `${missing.length} 张 IP 参考图不可用，已跳过：${missing.join('、')}`
}
