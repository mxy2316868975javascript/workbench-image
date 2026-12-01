import { Archive, Copy, Files, Maximize2, Pencil, RotateCcw, Star, Trash, UserRound } from 'lucide-react'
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
  onPreviewCover?: () => void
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
  onPreviewCover,
}: CharacterTileProps) {
  const visibleTags = card.tags.slice(0, 3)
  const extraTags = card.tags.length - visibleTags.length

  return (
    <article className="group flex flex-col overflow-hidden rounded-2xl border border-line bg-panel transition-all hover:border-ink-3/50">
      <div className="relative aspect-[3/4] overflow-hidden bg-bg">
        {coverUrl ? (
          <button
            type="button"
            onClick={onEdit}
            aria-label={`编辑 ${card.name}`}
            className="block h-full w-full cursor-pointer"
          >
            <img
              src={coverUrl}
              alt={`${card.name} 封面`}
              loading="lazy"
              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
            />
          </button>
        ) : (
          <button
            type="button"
            onClick={onEdit}
            className="flex h-full w-full cursor-pointer flex-col items-center justify-center gap-2 text-ink-3 transition-colors hover:text-ink-2"
          >
            <UserRound className="h-9 w-9 opacity-60" />
            <span className="text-xs">点击添加设定与封面</span>
          </button>
        )}

        <div className="absolute right-2.5 top-2.5 flex items-center gap-1">
          <IconButton
            size="sm"
            label={card.favorite ? '取消收藏' : '收藏'}
            active={card.favorite}
            onClick={onToggleFavorite}
            disabled={busy}
            className="border-line/70 bg-panel/80 backdrop-blur-md"
          >
            <Star className={cn('h-3.5 w-3.5', card.favorite && 'fill-current')} />
          </IconButton>
        </div>

        {coverUrl && onPreviewCover ? (
          <div className="absolute bottom-2.5 right-2.5 opacity-0 transition-opacity group-hover:opacity-100">
            <IconButton
              size="sm"
              label="看大图"
              onClick={onPreviewCover}
              className="border-line/70 bg-panel/80 backdrop-blur-md"
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </IconButton>
          </div>
        ) : null}

        {card.archived === 1 ? (
          <div className="absolute left-2.5 top-2.5">
            <Badge tone="warn">已归档</Badge>
          </div>
        ) : null}
      </div>

      <div className="flex flex-1 flex-col gap-2.5 p-3.5">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 className="truncate text-sm font-semibold text-ink">{card.name}</h3>
            <p className="truncate text-xs text-ink-3">{card.species || '未填物种设定'}</p>
          </div>

          {card.palette.length > 0 ? (
            <div className="flex shrink-0 items-center -space-x-1 pt-0.5">
              {card.palette.slice(0, 5).map((color) => (
                <span
                  key={color.id}
                  title={`${color.name || '颜色'} ${color.hex}`}
                  className="h-3.5 w-3.5 rounded-full border border-panel ring-1 ring-line"
                  style={{ backgroundColor: color.hex }}
                />
              ))}
            </div>
          ) : null}
        </div>

        {visibleTags.length > 0 ? (
          <div className="flex flex-wrap items-center gap-1">
            {visibleTags.map((tag) => (
              <Badge key={tag}>{tag}</Badge>
            ))}
            {extraTags > 0 ? <span className="text-[10px] text-ink-3">+{extraTags}</span> : null}
          </div>
        ) : null}

        <div className="mt-auto flex items-center gap-1.5 border-t border-line/70 pt-2.5">
          <Button
            size="sm"
            variant="secondary"
            onClick={onEdit}
            disabled={busy}
            className="flex-1"
            leftIcon={<Pencil className="h-3.5 w-3.5" />}
          >
            编辑
          </Button>
          <IconButton size="sm" label="复制提示词" onClick={onCopyPrompt} disabled={busy}>
            <Copy className="h-3.5 w-3.5" />
          </IconButton>
          <IconButton size="sm" label="复制角色卡" onClick={onDuplicate} disabled={busy}>
            <Files className="h-3.5 w-3.5" />
          </IconButton>
          <IconButton
            size="sm"
            label={card.archived === 1 ? '恢复' : '归档'}
            onClick={onToggleArchived}
            disabled={busy}
          >
            {card.archived === 1 ? <RotateCcw className="h-3.5 w-3.5" /> : <Archive className="h-3.5 w-3.5" />}
          </IconButton>
          <IconButton
            size="sm"
            label="删除"
            onClick={onDelete}
            disabled={busy}
            className="hover:border-danger/40 hover:text-danger"
          >
            <Trash className="h-3.5 w-3.5" />
          </IconButton>
        </div>
      </div>
    </article>
  )
}
