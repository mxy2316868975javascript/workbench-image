/** 角色资产与身份默认值：表情/动作槽位、空 persona、色板角色推断。 */

import type { CharacterAsset, CharacterAssetKind, CharacterColorRole, CharacterPersona } from './types.ts'

export function createEmptyPersona(): CharacterPersona {
  return { personality: '', voice: '', background: '', boundaries: [] }
}

export function createCharacterAsset(kind: CharacterAssetKind, input: Partial<CharacterAsset> = {}): CharacterAsset {
  return {
    id: input.id?.trim() || crypto.randomUUID(),
    name: input.name?.trim() ?? (kind === 'expression' ? '新表情' : '新动作'),
    description: input.description?.trim() ?? '',
    imageId: input.imageId?.trim() || null,
  }
}

/** imageId → 槽位信息；备份和复制时用来还原图片 kind/assetId。 */
export function characterAssetImageRefs(card: {
  expressions: CharacterAsset[]
  poses: CharacterAsset[]
}): Map<string, { kind: CharacterAssetKind; assetId: string }> {
  const refs = new Map<string, { kind: CharacterAssetKind; assetId: string }>()
  for (const item of card.expressions) {
    if (item.imageId) refs.set(item.imageId, { kind: 'expression', assetId: item.id })
  }
  for (const item of card.poses) {
    if (item.imageId) refs.set(item.imageId, { kind: 'pose', assetId: item.id })
  }
  return refs
}

/** 复制卡片或导入备份后，把槽位图指向新的图片 id。 */
export function remapCharacterAssetImages(assets: CharacterAsset[], idMap: Map<string, string>): CharacterAsset[] {
  return assets.map((item) => ({
    ...item,
    imageId: item.imageId ? (idMap.get(item.imageId) ?? null) : null,
  }))
}

const ACCENT_WORDS = /点缀|强调|高光|亮色|饰品/
const SECONDARY_WORDS = /阴影|暗部|深色|辅|次/

/** 旧卡没有 role 时按名称推断：点缀/高光 → accent，阴影/暗 → secondary，其余 → primary。 */
export function inferColorRole(name: string): CharacterColorRole {
  if (ACCENT_WORDS.test(name)) return 'accent'
  if (SECONDARY_WORDS.test(name)) return 'secondary'
  return 'primary'
}
