import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Badge, Button, Modal } from '@/components/ui'
import { type CharacterCard, getCharacterImage } from '@/lib/characters'
import { cn } from '@/lib/cn'
import type { NoteCharacterCandidate, NoteImageContent } from '@/lib/noteContent'
import { CandidateCard } from './CandidateCard'

interface CharacterPickerProps {
  open: boolean
  characters: CharacterCard[]
  candidates?: NoteCharacterCandidate[]
  contentImages?: NoteImageContent[]
  selectedId: string | null
  selectedCandidateId?: string | null
  loading?: boolean
  error?: string | null
  onRetry?: () => void
  onSelect: (card: CharacterCard | null) => void
  onSelectCandidate?: (id: string) => void
  onClose: () => void
}

function useCharacterCover(imageId: string | null) {
  const [url, setUrl] = useState<string | null>(null)

  useEffect(() => {
    if (!imageId) {
      setUrl(null)
      return
    }
    let active = true
    let objectUrl: string | null = null
    void getCharacterImage(imageId)
      .then((record) => {
        if (!active || !record) return
        objectUrl = URL.createObjectURL(record.blob)
        setUrl(objectUrl)
      })
      .catch(() => {
        /* 封面读取失败时显示占位。 */
      })
    return () => {
      active = false
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [imageId])

  return url
}

export function CharacterCover({ imageId, className }: { imageId: string | null; className?: string }) {
  const cover = useCharacterCover(imageId)
  if (!cover) {
    return (
      <span className={cn('flex h-full w-full items-center justify-center text-[10px] text-ink-3', className)}>
        无封面
      </span>
    )
  }
  return <img src={cover} alt="" className={cn('h-full w-full object-cover', className)} />
}

function CharacterOption({
  card,
  selected,
  onSelect,
}: {
  card: CharacterCard
  selected: boolean
  onSelect: () => void
}) {
  const referenceCount = card.referenceImageIds.length + (card.coverImageId ? 1 : 0)

  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onSelect}
      className={cn(
        'flex min-w-0 cursor-pointer flex-col gap-2 rounded-xl border p-2 text-left transition-colors',
        selected ? 'border-accent bg-accent-soft' : 'border-line bg-panel hover:border-ink-3',
      )}
    >
      <span className="flex aspect-[3/4] w-full items-center justify-center overflow-hidden rounded-lg border border-line bg-subtle">
        <CharacterCover imageId={card.coverImageId} />
      </span>
      <span className="min-w-0">
        <span className="block truncate text-xs font-semibold text-ink">{card.name}</span>
        <span className="mt-0.5 block truncate text-[10px] text-ink-3">
          {referenceCount > 0 ? `参考图 ${referenceCount} 张` : '没有参考图，一致性会弱一些'}
        </span>
      </span>
      {card.tags.length > 0 ? (
        <span className="flex flex-wrap gap-1">
          {card.tags.slice(0, 3).map((tag) => (
            <Badge key={tag} tone="muted">
              {tag}
            </Badge>
          ))}
        </span>
      ) : null}
    </button>
  )
}

export function CharacterPicker({
  open,
  characters,
  candidates = [],
  contentImages = [],
  selectedId,
  selectedCandidateId = null,
  loading = false,
  error = null,
  onRetry,
  onSelect,
  onSelectCandidate,
  onClose,
}: CharacterPickerProps) {
  const hasCards = characters.length > 0
  const hasCandidates = candidates.length > 0

  return (
    <Modal
      open={open}
      title="选择角色"
      description="可以选已保存的角色卡，也可以直接用当前内容解析出的候选；选中后会在全篇应用。"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>取消</Button>
          <Button
            variant={selectedId === null ? 'primary' : 'secondary'}
            onClick={() => {
              onSelect(null)
              onClose()
            }}
          >
            让 AI 决定
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {error ? (
          <p className="rounded-lg border border-warn/35 bg-warn-soft px-3 py-2 text-[11px] text-warn">
            读取已保存角色卡时出错：{error}
            {onRetry ? (
              <button type="button" className="ml-2 underline underline-offset-2" onClick={onRetry}>
                重试
              </button>
            ) : null}
          </p>
        ) : null}

        {hasCandidates ? (
          <section className="space-y-2">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-ink-3">当前内容的角色候选</p>
            <div className="grid gap-2">
              {candidates.map((candidate) => (
                <CandidateCard
                  key={candidate.id}
                  candidate={candidate}
                  image={contentImages.find((image) => image.id === candidate.referenceImageIds[0]) ?? null}
                  selected={selectedCandidateId === candidate.id}
                  onSelect={() => {
                    onSelectCandidate?.(candidate.id)
                    onClose()
                  }}
                />
              ))}
            </div>
          </section>
        ) : null}

        {hasCards ? (
          <section className="space-y-2">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-ink-3">已保存角色卡</p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {characters.map((card) => (
                <CharacterOption
                  key={card.id}
                  card={card}
                  selected={selectedId === card.id}
                  onSelect={() => {
                    onSelect(card)
                    onClose()
                  }}
                />
              ))}
            </div>
          </section>
        ) : loading ? (
          <div className="rounded-xl border border-line bg-subtle/40 p-5 text-center">
            <p className="text-xs text-ink-2">读取已保存角色卡…</p>
          </div>
        ) : !hasCandidates ? (
          <div className="rounded-xl border border-dashed border-line bg-subtle/40 p-5 text-center">
            <p className="text-xs text-ink-2">还没有角色卡。</p>
            <Link
              to="/characters"
              onClick={onClose}
              className="mt-2 inline-block text-xs font-medium text-accent underline-offset-2 hover:underline"
            >
              去创建角色卡
            </Link>
            <p className="mt-3 text-[10px] leading-4 text-ink-3">
              角色卡按当前浏览器站点保存在本机。如果角色卡页已有数据，请确认两个页面使用同一个地址和端口；归档的角色卡不会显示在这里。
            </p>
          </div>
        ) : (
          <p className="text-[11px] text-ink-3">没有已保存的角色卡；可以直接使用上方解析候选，或去角色卡页创建。</p>
        )}

        <p className="text-[11px] text-ink-3">
          每个角色最多带两张参考图，出图时封面优先；没有参考图时只靠文字描述，角色一致性会下降。
        </p>
      </div>
    </Modal>
  )
}
