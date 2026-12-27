import { useEffect, useMemo, useState } from 'react'
import { useImageViewer } from '@/components/image-viewer'
import { Badge, Button } from '@/components/ui'
import { seedBuiltinCharacters } from '@/features/characters/seed'
import { type CharacterCard, getCharacterImage, listCharacters } from '@/lib/characters'
import { isDeliverySelected } from '@/lib/link/plan-layout'
import { XHS_PUBLISH_SPEC } from '@/lib/link/publish-spec'
import { DEFAULT_ROLE_REPLACE_PROMPT } from '@/lib/link/role-replace-prompt'
import type { LinkDraft, RoleReplaceConfig } from '@/lib/link/types'
import { LinkImageGrid, type LinkImageItem } from '../components/LinkImageGrid'
import type { LinkRunMap } from './model'

interface ReferenceImage {
  id: string
  url: string
  label: string
}

export interface RoleReplacePanelProps {
  draft: LinkDraft
  run: LinkRunMap
  busy: boolean
  generated: Record<number, string>
  generatedPartial: Record<number, string>
  onUpdate: (patch: Partial<RoleReplaceConfig>) => void
  onRun: () => void
}

export function RoleReplacePanel({
  draft,
  run,
  busy,
  generated,
  generatedPartial,
  onUpdate,
  onRun,
}: RoleReplacePanelProps) {
  const viewer = useImageViewer()
  const config = draft.roleReplace
  const [characters, setCharacters] = useState<CharacterCard[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [references, setReferences] = useState<ReferenceImage[]>([])

  useEffect(() => {
    let alive = true
    void (async () => {
      try {
        await seedBuiltinCharacters()
        const list = await listCharacters()
        if (!alive) return
        setCharacters(list)
        setLoading(false)
      } catch (error) {
        if (!alive) return
        setLoadError(error instanceof Error ? error.message : '读取角色资产库失败')
        setLoading(false)
      }
    })()
    return () => {
      alive = false
    }
  }, [])

  useEffect(() => {
    let alive = true
    const urls: string[] = []
    const card = characters.find((item) => item.id === config.characterId)
    if (!card) {
      setReferences([])
      return
    }
    const imageIds = [
      ...(card.coverImageId ? [card.coverImageId] : []),
      ...card.referenceImageIds.filter((id) => id !== card.coverImageId),
    ]
    void (async () => {
      const list: ReferenceImage[] = []
      let referenceIndex = 0
      for (const imageId of imageIds) {
        try {
          const record = await getCharacterImage(imageId)
          if (!record) continue
          const url = URL.createObjectURL(record.blob)
          urls.push(url)
          const isCover = imageId === card.coverImageId
          let label = '封面'
          if (!isCover) {
            referenceIndex += 1
            label = `参考 ${referenceIndex}`
          }
          list.push({ id: imageId, url, label })
        } catch {
          /* 单张参考图读取失败时跳过 */
        }
      }
      if (!alive) {
        for (const url of urls) URL.revokeObjectURL(url)
        return
      }
      setReferences(list)
    })()
    return () => {
      alive = false
      for (const url of urls) URL.revokeObjectURL(url)
    }
  }, [characters, config.characterId])

  const selectedCharacter = characters.find((item) => item.id === config.characterId) ?? null
  const selectedRefs = new Set(config.referenceImageIds)
  const running = run.replace?.status === 'running'
  const total = draft.source?.imageUrls.length ?? 0
  const done = draft.imagePlan.filter((plan) => plan.status === 'done').length
  const failed = draft.imagePlan.filter((plan) => plan.status === 'error')
  const plannedCount = draft.imagePlan.length || total
  const overDeliverableLimit = plannedCount > XHS_PUBLISH_SPEC.imageMax
  const deliverableCount =
    draft.imagePlan.length > 0
      ? draft.imagePlan.filter(isDeliverySelected).length
      : Math.min(total, XHS_PUBLISH_SPEC.imageMax)
  const promptValue = config.prompt || DEFAULT_ROLE_REPLACE_PROMPT

  const resultItems = useMemo<LinkImageItem[]>(
    () =>
      draft.imagePlan
        .map((plan): LinkImageItem | null => {
          const src = generated[plan.index] || generatedPartial[plan.index] || ''
          if (!src) return null
          const label = plan.role === 'cover' ? '封面' : `第 ${plan.index + 1} 张`
          return {
            id: `replace-${plan.index}`,
            src,
            label,
            alt: label,
            downloadName: `replace-${plan.index + 1}.png`,
          }
        })
        .filter((item): item is LinkImageItem => item !== null),
    [draft.imagePlan, generated, generatedPartial],
  )

  const pickCharacter = (characterId: string) => {
    const card = characters.find((item) => item.id === characterId)
    if (!card) {
      onUpdate({ characterId: null, referenceImageIds: [] })
      return
    }
    const defaultRefs = card.coverImageId ? [card.coverImageId] : card.referenceImageIds.slice(0, 1)
    onUpdate({ characterId: card.id, referenceImageIds: defaultRefs })
  }

  const toggleReference = (imageId: string) => {
    if (selectedRefs.has(imageId)) {
      onUpdate({ referenceImageIds: config.referenceImageIds.filter((id) => id !== imageId) })
      return
    }
    if (config.referenceImageIds.length >= 3) return
    onUpdate({ referenceImageIds: [...config.referenceImageIds, imageId] })
  }

  return (
    <div className="space-y-3">
      <label className="flex items-start gap-2 rounded-lg border border-line bg-subtle/25 px-2.5 py-2 text-[12px] leading-5 text-ink-2">
        <input
          type="checkbox"
          className="mt-0.5"
          checked={config.enabled}
          disabled={busy}
          onChange={(event) => onUpdate({ enabled: event.target.checked })}
        />
        <span>
          <span className="block font-medium text-ink">启用角色替换</span>
          启用后跳过内容拆解、封面文案、样图和批量生成，直接把原帖图片里的人物替换成角色 IP 并进入预览/导出。
        </span>
      </label>

      {config.enabled ? (
        <>
          <div className="space-y-2 rounded-lg border border-line bg-subtle/25 px-2.5 py-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12px] font-medium text-ink">角色参考图</span>
              {selectedCharacter ? <Badge>{selectedCharacter.name}</Badge> : null}
            </div>
            {loading ? (
              <p className="text-[11px] text-ink-3">正在读取角色资产库…</p>
            ) : loadError ? (
              <p className="text-[11px] text-danger">{loadError}</p>
            ) : characters.length === 0 ? (
              <p className="text-[11px] text-ink-3">
                角色资产库还是空的，请先去「角色」页面创建角色卡并上传封面或参考图。
              </p>
            ) : (
              <>
                <select
                  value={config.characterId ?? ''}
                  disabled={busy}
                  onChange={(event) => pickCharacter(event.target.value)}
                  className="w-full rounded-md border border-line bg-panel px-2 py-1 text-[12px] text-ink outline-none focus:border-accent"
                >
                  <option value="">选择角色卡</option>
                  {characters.map((card) => (
                    <option key={card.id} value={card.id}>
                      {card.name}
                    </option>
                  ))}
                </select>
                {selectedCharacter && references.length === 0 ? (
                  <p className="text-[11px] text-warn">该角色卡没有封面或参考图，请先去角色资产库补充。</p>
                ) : null}
                {references.length > 0 ? (
                  <div className="space-y-1">
                    <p className="text-[11px] leading-5 text-ink-3">
                      选择 1-3 张参考图（已选 {config.referenceImageIds.length}/3）
                    </p>
                    <div className="grid grid-cols-4 gap-1.5">
                      {references.map((image) => {
                        const active = selectedRefs.has(image.id)
                        return (
                          <button
                            key={image.id}
                            type="button"
                            disabled={busy || (!active && config.referenceImageIds.length >= 3)}
                            onClick={() => toggleReference(image.id)}
                            className={`relative overflow-hidden rounded-md border text-left transition disabled:cursor-not-allowed disabled:opacity-50 ${
                              active ? 'border-accent ring-1 ring-accent' : 'border-line hover:border-accent/50'
                            }`}
                          >
                            <img
                              src={image.url}
                              alt={image.label}
                              className="aspect-square w-full bg-subtle/40 object-contain"
                            />
                            <span className="absolute bottom-0 left-0 right-0 truncate bg-black/55 px-1 py-0.5 text-[11px] text-white">
                              {image.label}
                            </span>
                          </button>
                        )
                      })}
                    </div>
                  </div>
                ) : null}
              </>
            )}
          </div>

          <div className="space-y-1.5 rounded-lg border border-line bg-subtle/25 px-2.5 py-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12px] font-medium text-ink">替换提示词</span>
              {config.prompt ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onUpdate({ prompt: '' })}
                  className="text-[11px] text-accent hover:underline disabled:opacity-50"
                >
                  恢复默认
                </button>
              ) : (
                <span className="text-[11px] text-ink-3">当前使用默认模板</span>
              )}
            </div>
            <textarea
              value={promptValue}
              disabled={busy}
              rows={10}
              onChange={(event) => onUpdate({ prompt: event.target.value })}
              className="w-full resize-y rounded-md border border-line bg-panel px-2 py-1.5 text-[12px] leading-5 text-ink outline-none focus:border-accent"
            />
            <p className="text-[11px] leading-5 text-ink-3">
              会自动补充参考图说明：第 1 张是原帖底图，第 2 张起是角色参考图。修改配置会清空已有替换结果。
            </p>
          </div>

          <div className="space-y-2 rounded-lg border border-line bg-subtle/25 px-2.5 py-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12px] text-ink-2">
                将替换 {total} 张原图{total > 0 ? '，第一张作封面' : ''}
              </span>
              {draft.imagePlan.length > 0 ? (
                <span className="text-[11px] text-ink-3">
                  {done}/{draft.imagePlan.length} 张完成
                  {overDeliverableLimit ? ` · ${deliverableCount} 张参与交付` : ''}
                </span>
              ) : null}
            </div>
            {overDeliverableLimit ? (
              <p className="text-[11px] leading-5 text-warn">
                原帖共 {plannedCount} 张，小红书单篇最多 {XHS_PUBLISH_SPEC.imageMax} 张，仅前{' '}
                {XHS_PUBLISH_SPEC.imageMax} 张参与交付与导出。
              </p>
            ) : null}
            <div className="flex flex-wrap gap-1.5">
              <Button
                size="sm"
                variant="primary"
                disabled={
                  busy ||
                  running ||
                  !config.enabled ||
                  !config.characterId ||
                  config.referenceImageIds.length === 0 ||
                  total === 0
                }
                onClick={onRun}
              >
                {running ? '替换中…' : draft.imagePlan.some((plan) => plan.status === 'done') ? '重新替换' : '开始替换'}
              </Button>
            </div>
            {failed.length > 0 ? (
              <div className="space-y-1">
                {failed.slice(0, 3).map((plan) => (
                  <p key={plan.index} className="text-[11px] leading-5 text-danger">
                    第 {plan.index + 1} 张：{plan.error || '替换失败'}
                  </p>
                ))}
              </div>
            ) : null}
            {resultItems.length > 0 ? (
              <LinkImageGrid
                items={resultItems}
                onOpen={(index) => viewer.open(resultItems, index, { allowDownload: true })}
              />
            ) : null}
          </div>
        </>
      ) : (
        <p className="rounded-lg border border-line bg-subtle/25 px-2.5 py-2 text-[11px] leading-5 text-ink-3">
          未启用时按原链路继续：内容拆解 → 封面文案 → 样图 → 批量生成 → 结果预览。
        </p>
      )}
    </div>
  )
}
