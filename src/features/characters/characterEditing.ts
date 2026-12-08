import type { CharacterDraft } from '@/lib/characters'

/** 比较规范化后的保存内容，列表行的 UI 标识不算修改。 */
export function characterChanges(
  baseline: CharacterDraft,
  current: CharacterDraft,
  images: { coverChanged: boolean; added: number; removed: number },
): string[] {
  const profile = ({ shots: _shots, palette, ...fields }: CharacterDraft) => ({
    ...fields,
    palette: palette.map(({ name, role, hex }) => [name, role, hex]),
  })
  const shots = (draft: CharacterDraft) =>
    draft.shots.map(
      ({ purpose, prompt, promptMode, negativePrompt, size, seed, role, referenceIds, candidateCount, view }) => [
        purpose,
        prompt,
        promptMode,
        negativePrompt,
        size,
        seed,
        role,
        referenceIds,
        candidateCount,
        view,
      ],
    )
  const changes: string[] = []
  if (JSON.stringify(profile(baseline)) !== JSON.stringify(profile(current))) changes.push('角色设定已修改')
  if (JSON.stringify(shots(baseline)) !== JSON.stringify(shots(current))) changes.push('镜头已修改')
  if (images.coverChanged) changes.push('封面已修改')
  if (images.added) changes.push(`新增 ${images.added} 张参考图`)
  if (images.removed) changes.push(`移除 ${images.removed} 张参考图`)
  return changes
}
