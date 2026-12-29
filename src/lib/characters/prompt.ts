import { CHARACTER_COLOR_ROLE_LABELS, type CharacterAsset, type CharacterDraft, type CharacterShot } from './types.ts'

/** 角色卡文本块；顺序固定，字段为空时跳过。 */
export function buildCharacterPrompt(card: CharacterDraft, options: { includeLineStyle?: boolean } = {}): string {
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
  if (options.includeLineStyle !== false) push('线条', card.lineStyle)

  const locks = card.locks.map((item) => item.trim()).filter(Boolean)
  if (locks.length > 0) lines.push(`禁改：${locks.join('、')}`)

  push('可变', card.flexible)
  push('表演', card.acting ?? '')

  return lines.join('\n')
}

const COMPANION_FORBIDDEN_PATTERN =
  /不出现第二角色|不要出现第二角色|禁止(?:出现)?(?:第二角色|配角|额外角色)|无配角|no second character|no extra characters?|no other characters?/i
const COMPANION_ALLOWED_PATTERN =
  /配角|小跟班|小跟友|小伙伴|伙伴|小生物|小动物|小精灵|第二角色|second character|companion|sidekick/i

/** 从角色设定文本判断红绘是否允许出现配角；禁止词优先，未明确允许时默认禁止。 */
export function resolveCompanionPermission(text: string | null | undefined): boolean {
  const value = String(text ?? '').trim()
  if (!value) return false
  if (COMPANION_FORBIDDEN_PATTERN.test(value)) return false
  return COMPANION_ALLOWED_PATTERN.test(value)
}

/** 红绘专用角色上下文：补充角色卡表情/姿态参考与配角权限，不改变角色参考图生成提示词。 */
export function buildRedrawCharacterContext(card: CharacterDraft): string {
  const base = buildCharacterPrompt(card, { includeLineStyle: false })
  const allowed = resolveCompanionPermission([card.flexible, card.acting, card.notes].join('\n'))
  const summarize = (assets: CharacterAsset[] | undefined) =>
    (assets ?? [])
      .map((asset) => {
        const name = asset.name.trim()
        const desc = asset.description.trim()
        if (!name && !desc) return ''
        if (!desc) return name
        if (!name) return desc.slice(0, 24)
        return `${name}（${desc.slice(0, 24)}）`
      })
      .filter(Boolean)
      .slice(0, 8)
      .join('、')
  const expressions = summarize(card.expressions)
  const poses = summarize(card.poses)
  const lines = [base]
  if (expressions) lines.push(`表情参考：${expressions}`)
  if (poses) lines.push(`动作姿态参考：${poses}`)
  lines.push(
    allowed
      ? '配角权限：允许出现配角；本卡有 companion 指令时必须出现并完成互动。'
      : '配角权限：禁止出现额外角色；本卡 companion 必须写“无额外配角”。',
  )
  return lines.filter(Boolean).join('\n')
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
