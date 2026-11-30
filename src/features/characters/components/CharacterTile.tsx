import { Archive, Copy, Files, Pencil, RotateCcw, Star, Trash, UserRound } from 'lucide-react'
import { Badge, Button, IconButton } from '@/components/ui'
import type { CharacterCard } from '@/lib/characters'
import { cn } from '@/lib/cn'

interface CharacterTileProps {
  card: CharacterCard
  coverUrl: string | null
  busy: boolean
  onEdit: () => void
  onCopyPrompt: () => void
  onDuplicate: () => void
  onToggleFavorite: () => void
  onToggleArchived: () => void
  onDelete: () => void
}

function formatDate(timestamp: number): string {
  return new Date(timestamp).toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' })
}

export function CharacterTile({
  card,
  coverUrl,
  busy,
  onEdit,
  onCopyPrompt,
  onDuplicate,
  onToggleFavorite,
  onToggleArchived,
  onDelete,
}: CharacterTileProps) {
  const visibleTags = card.tags.slice(0, 3)
  const extraTags = card.tags.length - visibleTags.length

  return (
    <article className="group flex flex-col overflow-hidden rounded-xl border border-line bg-panel transition-colors hover:border-ink-3/40">
      <div className="relative aspect-[3/4] bg-subtle">
        {coverUrl ? (
          <img src={coverUrl} alt={`${card.name} 封面`} loading="lazy" className="h-full w-full object-cover" />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-ink-3">
            <UserRound className="h-8 w-8" />
            <span className="text-[11px]">未设封面</span>
          </div>
        )}

        <div className="absolute right-2 top-2">
          <IconButton
            size="sm"
            label={card.favorite ? '取消收藏' : '收藏'}
            active={card.favorite}
            onClick={onToggleFavorite}
            disabled={busy}
            className="bg-panel/85 backdrop-blur-sm disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Star className={cn('h-3.5 w-3.5', card.favorite && 'fill-current')} />
          </IconButton>
        </div>

        {card.archived === 1 ? (
          <div className="absolute left-2 top-2">
            <Badge>已归档</Badge>
          </div>
        ) : null}
      </div>

      <div className="flex flex-1 flex-col gap-2 p-3">
        <div className="min-w-0">
          <h3 className="truncate text-sm font-semibold text-ink">{card.name}</h3>
          <p className="truncate text-[11px] text-ink-3">{card.species || '未填物种'}</p>
        </div>

        {card.palette.length > 0 ? (
          <div className="flex flex-wrap items-center gap-1">
            {card.palette.slice(0, 6).map((color) => (
              <span
                key={color.id}
                title={`${color.name || '颜色'} ${color.hex}`}
                className="h-3 w-3 rounded-full border border-line"
                style={{ backgroundColor: color.hex }}
              />
            ))}
          </div>
        ) : null}

        {visibleTags.length > 0 ? (
          <div className="flex flex-wrap items-center gap-1">
            {visibleTags.map((tag) => (
              <Badge key={tag}>{tag}</Badge>
            ))}
            {extraTags > 0 ? <span className="text-[10px] text-ink-3">+{extraTags}</span> : null}
          </div>
        ) : null}

        <p className="text-[10px] text-ink-3">更新于 {formatDate(card.updatedAt)}</p>

        <div className="mt-auto flex flex-wrap items-center gap-1 border-t border-line pt-2">
          <Button
            size="sm"
            variant="secondary"
            onClick={onEdit}
            disabled={busy}
            leftIcon={<Pencil className="h-3.5 w-3.5" />}
          >
            编辑
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={onCopyPrompt}
            disabled={busy}
            leftIcon={<Copy className="h-3.5 w-3.5" />}
          >
            提示词
          </Button>
          <span className="flex-1" />
          <IconButton
            size="sm"
            label="复制角色卡"
            onClick={onDuplicate}
            disabled={busy}
            className="disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Files className="h-3.5 w-3.5" />
          </IconButton>
          <IconButton
            size="sm"
            label={card.archived === 1 ? '恢复' : '归档'}
            onClick={onToggleArchived}
            disabled={busy}
            className="disabled:cursor-not-allowed disabled:opacity-50"
          >
            {card.archived === 1 ? <RotateCcw className="h-3.5 w-3.5" /> : <Archive className="h-3.5 w-3.5" />}
          </IconButton>
          <IconButton
            size="sm"
            label="删除"
            onClick={onDelete}
            disabled={busy}
            className="text-ink-3 hover:text-danger disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Trash className="h-3.5 w-3.5" />
          </IconButton>
        </div>
      </div>
    </article>
  )
}
