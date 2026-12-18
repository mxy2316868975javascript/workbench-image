import { ExternalLink, Play } from 'lucide-react'
import { useImageViewer } from '@/components/image-viewer'
import { Badge } from '@/components/ui'
import { formatDateOnly } from '@/lib/date-time'
import { cleanLinkSource } from '@/lib/link/publish-spec'
import type { LinkSource } from '@/lib/link/types'
import { platformLabel } from '@/lib/link/types'

function displayNumber(value: number | null): string {
  return value === null ? '—' : new Intl.NumberFormat('zh-CN').format(value)
}

export function SourceCard({ source }: { source: LinkSource }) {
  const viewer = useImageViewer()
  const cleaned = cleanLinkSource({ title: source.title, caption: source.caption, tags: source.tags })
  const title = cleaned.title
  const caption = cleaned.caption
  const tags = cleaned.tags
  const stats = [
    { label: '赞', value: source.stats.likes },
    { label: '收藏', value: source.stats.collects },
    { label: '评论', value: source.stats.comments },
    { label: '分享', value: source.stats.shares },
  ]

  return (
    <div className="space-y-3.5">
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge tone="accent">{platformLabel(source.platform)}</Badge>
          {source.publishedAt ? (
            <span className="text-[10px] text-ink-3">{formatDateOnly(source.publishedAt)}</span>
          ) : null}
        </div>
        <h3 className="text-[15px] font-semibold leading-5 text-ink">{title || '未命名内容'}</h3>
        <p className="text-[11px] text-ink-2">{source.author || '未知作者'}</p>
      </div>

      <div className="grid grid-cols-4 gap-1.5">
        {stats.map((item) => (
          <div key={item.label} className="rounded-lg border border-line bg-subtle/40 px-2 py-1.5">
            <p className="font-mono text-[12px] font-semibold tabular-nums text-ink">{displayNumber(item.value)}</p>
            <p className="mt-0.5 text-[9px] text-ink-3">{item.label}</p>
          </div>
        ))}
      </div>

      {tags.length > 0 ? (
        <div className="flex flex-wrap gap-1">
          {tags.map((tag) => (
            <span key={tag} className="rounded-md bg-subtle/70 px-1.5 py-0.5 text-[10px] text-ink-3">
              #{tag}
            </span>
          ))}
        </div>
      ) : null}

      {caption ? <p className="line-clamp-6 whitespace-pre-wrap text-[11px] leading-5 text-ink-2">{caption}</p> : null}

      {source.imageUrls.length > 0 ? (
        <div className="grid grid-cols-3 gap-1.5">
          {source.imageUrls.slice(0, 6).map((url, index) => (
            <button
              key={url}
              type="button"
              className="aspect-[3/4] w-full cursor-zoom-in overflow-hidden rounded-lg border border-line"
              aria-label={`查看第 ${index + 1} 张图`}
              onClick={() => {
                const items = source.imageUrls.map((src, i) => ({
                  id: src,
                  src,
                  label: `配图 ${i + 1}`,
                  alt: `配图 ${i + 1}`,
                }))
                viewer.open(items, index, { allowDownload: true })
              }}
            >
              <img
                src={url}
                alt=""
                loading="lazy"
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover transition-opacity hover:opacity-80"
              />
            </button>
          ))}
        </div>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <a
          href={source.url}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 rounded-lg border border-line bg-subtle/50 px-2 py-1 text-[10px] text-ink-2 transition-colors hover:bg-hover hover:text-ink"
        >
          <ExternalLink className="h-3 w-3" />
          打开原链接
        </a>
        {source.videoUrl ? (
          <a
            href={source.videoUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 rounded-lg border border-line bg-subtle/50 px-2 py-1 text-[10px] text-ink-2 transition-colors hover:bg-hover hover:text-ink"
          >
            <Play className="h-3 w-3" />
            视频地址
          </a>
        ) : null}
      </div>
    </div>
  )
}
