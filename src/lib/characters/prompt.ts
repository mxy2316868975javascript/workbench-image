import { CHARACTER_COLOR_ROLE_LABELS, type CharacterDraft, type CharacterShot } from './types.ts'

/** 角色卡文本块；顺序固定，字段为空时跳过。 */
export function buildCharacterPrompt(card: CharacterDraft): string {
  const lines: string[] = []

  const push = (label: string, value: string) => {
    const text = value.trim()
    if (text) lines.push(`${label}：${text}`)
  }

  push('名称', card.name)
  push('物种', card.species)
  push('比例', card.proportion)
  push('头脸', card.face)

  const palette = card.palette
    .filter((color) => color.hex.trim())
    .map((color) => {
      const hex = color.hex.trim()
      const name = color.name.trim() || '颜色'
      const role = color.role ? CHARACTER_COLOR_ROLE_LABELS[color.role] : ''
      if (!role || name === role) return `${name} ${hex}`
      return `${role}·${name} ${hex}`
    })
    .join('，')
  if (palette) lines.push(`配色：${palette}`)

  push('服装', card.outfit)
  push('标志物', card.markers)
  push('线条', card.lineStyle)

  const locks = card.locks.map((item) => item.trim()).filter(Boolean)
  if (locks.length > 0) lines.push(`禁改：${locks.join('、')}`)

  push('可变', card.flexible)
  push('表演', card.acting ?? '')

  return lines.join('\n')
}

/** 人格块：只给文本模型，不进出图提示词。 */
export function buildCharacterPersona(card: CharacterDraft): string {
  const persona = card.persona
  if (!persona) return ''

  const lines: string[] = []
  const push = (label: string, value: string) => {
    const text = value.trim()
    if (text) lines.push(`${label}：${text}`)
  }

  push('性格', persona.personality ?? '')
  push('语气', persona.voice ?? '')
  push('身份与世界观', persona.background ?? '')
  const boundaries = (persona.boundaries ?? []).map((item) => item.trim()).filter(Boolean)
  if (boundaries.length > 0) lines.push(`内容边界：${boundaries.join('；')}`)

  return lines.join('\n')
}

/** 视觉设定 + 人格；用于剧本、文案等文本生成，图片提示词仍用 buildCharacterPrompt。 */
export function buildCharacterTextProfile(card: CharacterDraft): string {
  return [buildCharacterPrompt(card), buildCharacterPersona(card)].filter(Boolean).join('\n\n')
}

export const SHEET_REQUIREMENTS = '同一角色设定图；纯色浅背景；不要出现任何文字、水印、签名；避免多余肢体和重复人物。'

export interface ImagePromptOptions {
  /** 本次请求会带参考图时，明确告诉模型参考图的优先级 */
  referenceCount?: number
}

/** 出图提示词：画风 + 角色卡 + 本镜头画面 + 固定要求。 */
export function buildImagePrompt(card: CharacterDraft, shotPrompt: string, options: ImagePromptOptions = {}): string {
  const sections: string[] = []

  const style = card.style.trim()
  if (style) sections.push(`[画风]\n${style}`)

  const character = buildCharacterPrompt(card)
  if (character) sections.push(`[角色卡]\n${character}`)

  const shot = shotPrompt.trim()
  if (shot) sections.push(`[画面]\n${shot}`)

  if ((options.referenceCount ?? 0) > 0) {
    sections.push(
      `[参考]\n第一张参考图是主参考。外貌、脸型、配色、服装和标志物必须与参考图一致；不要融合其他角色，不要改变禁改项。`,
    )
  }

  sections.push(`[要求]\n${SHEET_REQUIREMENTS}`)
  return sections.join('\n\n')
}

/**
 * 本次镜头真正发给模型的提示词。
 * full：prompt 原样返回，不追加画风、角色卡、要求或参考段。
 * legacy：保留旧卡行为，用 buildImagePrompt 拼接。
 */
export function buildShotPrompt(card: CharacterDraft, shot: CharacterShot, options: ImagePromptOptions = {}): string {
  return shot.promptMode === 'legacy' ? buildImagePrompt(card, shot.prompt, options) : shot.prompt.trim()
}
