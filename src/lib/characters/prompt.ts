import type { CharacterDraft } from './types'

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
    .map((color) => `${color.name.trim() || '颜色'} ${color.hex.trim()}`)
    .join('，')
  if (palette) lines.push(`配色：${palette}`)

  push('服装', card.outfit)
  push('标志物', card.markers)
  push('线条', card.lineStyle)

  const locks = card.locks.map((item) => item.trim()).filter(Boolean)
  if (locks.length > 0) lines.push(`禁改：${locks.join('、')}`)

  push('可变', card.flexible)

  return lines.join('\n')
}

const IMAGE_REQUIREMENTS = '同一角色设定图；纯色浅背景；不要出现任何文字、水印、签名；避免多余肢体和重复人物。'

/** 出图提示词：画风 + 角色卡 + 本镜头画面 + 固定要求。 */
export function buildImagePrompt(card: CharacterDraft, shotPrompt: string): string {
  const sections: string[] = []

  const style = card.style.trim()
  if (style) sections.push(`[画风]\n${style}`)

  const character = buildCharacterPrompt(card)
  if (character) sections.push(`[角色卡]\n${character}`)

  const shot = shotPrompt.trim()
  if (shot) sections.push(`[画面]\n${shot}`)

  sections.push(`[要求]\n${IMAGE_REQUIREMENTS}`)
  return sections.join('\n\n')
}
