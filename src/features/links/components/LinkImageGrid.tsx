import { cn } from '@/lib/cn'

export interface LinkImageItem {
  id: string
  src: string
  label: string
  alt: string
  downloadName?: string
}

/** 链接拆解的缩略图网格：点击任意一张交给查看器打开。 */
export function LinkImageGrid({
  items,
  onOpen,
  columns = 3,
  className,
}: {
  items: LinkImageItem[]
  onOpen: (index: number) => void
  columns?: 2 | 3 | 4
  className?: string
}) {
  const cols = columns === 2 ? 'grid-cols-2' : columns === 4 ? 'grid-cols-4' : 'grid-cols-3'
  return (
    <div className={cn('grid gap-1.5', cols, className)}>
      {items.map((item, index) => (
        <button
          key={item.id}
          type="button"
          onClick={() => onOpen(index)}
          className="group relative cursor-pointer overflow-hidden rounded-lg border border-line bg-subtle/30 text-left"
        >
          <img
            src={item.src}
            alt={item.alt}
            loading="lazy"
            className="aspect-[3/4] w-full object-cover transition-transform group-hover:scale-[1.02]"
          />
          <span className="absolute bottom-1 left-1 rounded bg-black/55 px-1 py-0.5 text-[9px] text-white">
            {item.label}
          </span>
        </button>
      ))}
    </div>
  )
}
