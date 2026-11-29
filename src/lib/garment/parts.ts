/**
 * 部件图 Prompt：完全本地拼装，不经过模型，保证每个部件都有统一的隔离、白底和去标识约束。
 */
import { GARMENT_CATEGORY_EN } from './spec'
import type { GarmentPart, GarmentSource, GarmentSpec } from './types'

export const MAX_PART_REFS = 3

/** 参考图优先级：正面 > 背面 > 细节 > 其他 */
export function pickPartRefs(sources: GarmentSource[], limit = MAX_PART_REFS): GarmentSource[] {
  const rank = { front: 0, back: 1, detail: 2, other: 3 } as const
  return [...sources].sort((a, b) => rank[a.view] - rank[b.view]).slice(0, Math.max(0, limit))
}

const ISOLATION =
  'Single isolated object: no person, no mannequin, no hanger, no styling props, no collage, no multiple views, no text, no logo, no brand label, no watermark.'

function colorHint(spec: GarmentSpec): string {
  const colors = spec.colors.filter((color) => color.hex)
  if (colors.length === 0) return ''
  const list = colors.slice(0, 3).map((color) => `${color.name} ${color.hex}`).join(', ')
  return `Dominant colors: ${list}.`
}

export function buildPartPrompt(part: GarmentPart, spec: GarmentSpec): string {
  const categoryEn = GARMENT_CATEGORY_EN[spec.category]
  const lines: string[] = []

  if (part.nameEn.includes('label')) {
    lines.push('Product photography of one blank woven care label, photographed flat.')
    lines.push('The label must be completely blank: no letters, no numbers, no symbols, no brand marks, no care icons.')
  } else if (part.nameEn.includes('lining')) {
    lines.push(`Product photography of the detached ${part.nameEn} from the reference ${categoryEn}, inside face up.`)
    if (!spec.lining.trim()) {
      lines.push('The lining is not visible in the reference photos: use a plain matte lining in a matching neutral tone, no pattern.')
    }
  } else {
    lines.push(`Product photography of one detached ${part.nameEn} from the reference ${categoryEn}.`)
  }

  lines.push('Lay it flat and centered, front elevation, on a pure white seamless background, the full piece visible with an even margin.')
  lines.push('Soft even studio light, minimal shadow, sharp focus across the whole piece.')
  lines.push(
    'Match the reference garment exactly: same fabric texture and weave, same color, same thickness, same edge finishing, same topstitching and seam details.',
  )
  const hint = colorHint(spec)
  if (hint && !part.nameEn.includes('label')) lines.push(hint)
  if (part.evidence === 'assumed' && !part.nameEn.includes('label')) {
    lines.push(
      'This part is not clearly visible in the reference photos: reconstruct it plausibly and keep it structurally consistent with the garment, without inventing decorative elements.',
    )
  }
  lines.push(ISOLATION)
  return lines.join('\n')
}

/** 批量补齐 Prompt：已有内容不覆盖，用户手改优先 */
export function withPartPrompts(parts: GarmentPart[], spec: GarmentSpec): GarmentPart[] {
  return parts.map((part) => (part.prompt.trim() ? part : { ...part, prompt: buildPartPrompt(part, spec) }))
}

/** 重算全部 Prompt：用于 spec 改动后同步；用户手改的 Prompt 会被覆盖，调用前需确认 */
export function rebuildPartPrompts(parts: GarmentPart[], spec: GarmentSpec): GarmentPart[] {
  return parts.map((part) => ({ ...part, prompt: buildPartPrompt(part, spec) }))
}
