import { Plus, Star, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Badge, Button, Field, IconButton, Input, Select, Textarea } from '@/components/ui'
import { buildCharacterPrompt, type CharacterCard, getCharacterImage, listCharacters } from '@/lib/characters'
import { type ComicCastMember, MAX_CAST } from '@/lib/comic'
import { getComicImage } from '@/lib/db/comicImages'

interface CastEditorProps {
  cast: ComicCastMember[]
  style: string
  onCastChange: (cast: ComicCastMember[]) => void
  onStyleChange: (style: string) => void
}

function CastReferenceThumb({ id, onRemove }: { id: string; onRemove: () => void }) {
  const [url, setUrl] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    let created: string | null = null
    void (async () => {
      const characterImage = await getCharacterImage(id)
      const record = characterImage ?? (await getComicImage(id))
      if (!record) return
      created = URL.createObjectURL(record.blob)
      if (!cancelled) setUrl(created)
    })()
    return () => {
      cancelled = true
      if (created) URL.revokeObjectURL(created)
    }
  }, [id])

  if (!url) return null
  return (
    <span className="relative inline-block">
      <img src={url} alt="" className="h-12 w-12 rounded-lg border border-line object-cover" />
      <button
        type="button"
        onClick={onRemove}
        aria-label="移除参考图"
        className="absolute -right-1 -top-1 flex h-4 w-4 cursor-pointer items-center justify-center rounded-full bg-danger text-[10px] text-on-accent"
      >
        ×
      </button>
    </span>
  )
}

export function CastEditor({ cast, style, onCastChange, onStyleChange }: CastEditorProps) {
  const [library, setLibrary] = useState<CharacterCard[]>([])
  const [selected, setSelected] = useState('')

  useEffect(() => {
    let active = true
    void listCharacters()
      .then((cards) => {
        if (active) setLibrary(cards.filter((card) => card.archived !== 1))
      })
      .catch((error) => console.warn('[角色组] 读取角色库失败', error))
    return () => {
      active = false
    }
  }, [])

  const addFromLibrary = async (cardId: string) => {
    setSelected('')
    const card = library.find((item) => item.id === cardId)
    if (!card || cast.length >= MAX_CAST) return

    const referenceIds = [card.coverImageId, ...card.referenceImageIds]
      .filter((id): id is string => Boolean(id))
      .slice(0, 2)
    const member: ComicCastMember = {
      id: crypto.randomUUID(),
      cardId: card.id,
      name: card.name,
      description: buildCharacterPrompt(card),
      referenceIds,
    }
    onCastChange([...cast, member])
  }

  const updateMember = (id: string, patch: Partial<ComicCastMember>) => {
    onCastChange(cast.map((member) => (member.id === id ? { ...member, ...patch } : member)))
  }

  const removeMember = (id: string) => {
    onCastChange(cast.filter((member) => member.id !== id))
  }

  const makePrimary = (id: string) => {
    const member = cast.find((item) => item.id === id)
    if (!member) return
    onCastChange([member, ...cast.filter((item) => item.id !== id)])
  }

  return (
    <div className="space-y-3.5 rounded-xl border border-line bg-bg/50 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold text-ink">项目角色组</span>
        <div className="w-52">
          <Select
            className="h-8 text-xs"
            aria-label="从角色库添加角色"
            value={selected}
            disabled={cast.length >= MAX_CAST}
            onChange={(event) => void addFromLibrary(event.target.value)}
          >
            <option value="">
              {cast.length >= MAX_CAST ? `最多 ${MAX_CAST} 个角色` : `从角色库添加（${library.length}）`}
            </option>
            {library.map((card) => (
              <option key={card.id} value={card.id}>
                {card.name}
              </option>
            ))}
          </Select>
        </div>
      </div>

      {cast.length === 0 ? (
        <p className="rounded-lg border border-dashed border-line px-3 py-3 text-xs text-ink-3">
          还没有角色。先从角色库添加，或者去 <span className="text-accent">/characters</span> 提取一个。
        </p>
      ) : (
        <div className="space-y-2.5">
          {cast.map((member, index) => (
            <div key={member.id} className="space-y-2 rounded-lg border border-line bg-panel p-3">
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  value={member.name}
                  onChange={(event) => updateMember(member.id, { name: event.target.value })}
                  className="h-8 max-w-40 text-xs"
                  aria-label={`角色 ${index + 1} 名称`}
                />
                {index === 0 ? <Badge tone="accent">主角</Badge> : null}
                {member.cardId ? <Badge tone="muted">角色卡</Badge> : null}
                <span className="flex-1" />
                {index > 0 ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => makePrimary(member.id)}
                    leftIcon={<Star className="h-3.5 w-3.5" />}
                  >
                    设为主角
                  </Button>
                ) : null}
                <IconButton
                  size="sm"
                  label="移除角色"
                  onClick={() => removeMember(member.id)}
                  className="hover:text-danger"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </IconButton>
              </div>

              <Textarea
                value={member.description}
                onChange={(event) => updateMember(member.id, { description: event.target.value })}
                className="min-h-20 text-xs"
                aria-label={`角色 ${index + 1} 描述`}
                placeholder="外貌、比例、服装、配色和标志物；每个角色独立一段"
              />

              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] text-ink-3">参考图 {member.referenceIds.length}/2</span>
                {member.referenceIds.map((id) => (
                  <CastReferenceThumb
                    key={id}
                    id={id}
                    onRemove={() =>
                      updateMember(member.id, {
                        referenceIds: member.referenceIds.filter((referenceId) => referenceId !== id),
                      })
                    }
                  />
                ))}
                {member.referenceIds.length === 0 ? (
                  <span className="text-[11px] text-warn">没有参考图，一致性会明显下降</span>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      )}

      <Field label="项目画风" htmlFor="comic-style">
        <Textarea
          id="comic-style"
          value={style}
          onChange={(event) => onStyleChange(event.target.value)}
          className="min-h-16 text-xs"
          placeholder="整组画面共用的画风：媒介、线条、上色、纸张、背景"
        />
      </Field>

      <p className="flex items-center gap-1 text-[11px] text-ink-3">
        <Plus className="h-3 w-3" />
        生成的候选图可以在画布左侧「设为参考」追加到第一个角色。
      </p>
    </div>
  )
}
