import { MessagesSquare } from 'lucide-react'
import { useMemo, useState } from 'react'
import type { BadgeTone } from '@/components/ui'
import { Badge, Button, EmptyState, Input } from '@/components/ui'
import { classifyComment } from '@/lib/link/analyze'
import type { LinkCategoryKey, LinkComment } from '@/lib/link/types'

const CATEGORY_LABEL: Record<LinkCategoryKey, string> = {
  ask: '求解释',
  remix: '二创',
  debate: '抬杠',
  chain: '接龙',
  summary: '课代表',
  negative: '吐槽',
  positive: '捧场',
  ad: '广告',
  other: '其他',
}

const CATEGORY_TONE: Record<LinkCategoryKey, BadgeTone> = {
  ask: 'info',
  remix: 'accent',
  debate: 'warn',
  chain: 'accent',
  summary: 'success',
  negative: 'danger',
  positive: 'success',
  ad: 'danger',
  other: 'muted',
}

const PAGE_SIZE = 50

export function CommentTable({ comments }: { comments: LinkComment[] }) {
  const [query, setQuery] = useState('')
  const [topOnly, setTopOnly] = useState(false)
  const [page, setPage] = useState(0)

  const filtered = useMemo(() => {
    const keyword = query.trim().toLowerCase()
    return comments.filter((comment) => {
      if (topOnly && comment.isSub) return false
      if (!keyword) return true
      return (
        comment.content.toLowerCase().includes(keyword) ||
        comment.author.toLowerCase().includes(keyword) ||
        comment.ipLocation.toLowerCase().includes(keyword)
      )
    })
  }, [comments, query, topOnly])

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const currentPage = Math.min(page, pageCount - 1)
  const rows = filtered.slice(currentPage * PAGE_SIZE, currentPage * PAGE_SIZE + PAGE_SIZE)

  if (comments.length === 0) {
    return (
      <EmptyState
        icon={<MessagesSquare className="h-6 w-6" />}
        title="还没有评论"
        description="评论区可能关闭、需要登录，或页面结构变了。可以先检查抓取警告。"
      />
    )
  }

  return (
    <div className="space-y-2.5">
      <div className="flex items-center gap-2">
        <Input
          value={query}
          onChange={(event) => {
            setQuery(event.target.value)
            setPage(0)
          }}
          placeholder="搜评论、作者或 IP"
          className="h-8 text-[11px]"
        />
        <label className="flex shrink-0 cursor-pointer items-center gap-1 text-[10px] text-ink-3">
          <input
            type="checkbox"
            checked={topOnly}
            onChange={(event) => {
              setTopOnly(event.target.checked)
              setPage(0)
            }}
            className="h-3 w-3 accent-[var(--accent)]"
          />
          只看主评论
        </label>
      </div>

      <div className="flex items-center justify-between text-[10px] text-ink-3">
        <span>
          {filtered.length} / {comments.length} 条
        </span>
        <span>
          {currentPage + 1} / {pageCount} 页
        </span>
      </div>

      <div className="space-y-1.5">
        {rows.map((comment) => {
          const category = classifyComment(comment)
          return (
            <article key={comment.id} className="rounded-lg border border-line bg-subtle/25 px-2.5 py-2">
              <div className="flex items-center gap-1.5">
                <span className="min-w-0 flex-1 truncate text-[11px] font-medium text-ink">{comment.author}</span>
                {comment.isSub ? <Badge tone="muted">回复</Badge> : null}
                <Badge tone={CATEGORY_TONE[category]}>{CATEGORY_LABEL[category]}</Badge>
                <span className="shrink-0 font-mono text-[10px] tabular-nums text-ink-3">赞 {comment.likeCount}</span>
              </div>
              <p className="mt-1 whitespace-pre-wrap break-words text-[11px] leading-4 text-ink-2">{comment.content}</p>
              <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[9px] text-ink-3">
                {comment.ipLocation ? <span>{comment.ipLocation}</span> : null}
                {comment.createdAt ? <span>{comment.createdAt}</span> : null}
                {comment.replyCount > 0 ? <span>{comment.replyCount} 条回复</span> : null}
              </div>
            </article>
          )
        })}
      </div>

      {pageCount > 1 ? (
        <div className="flex items-center justify-between gap-2">
          <Button size="sm" variant="secondary" disabled={currentPage <= 0} onClick={() => setPage(currentPage - 1)}>
            上一页
          </Button>
          <Button
            size="sm"
            variant="secondary"
            disabled={currentPage >= pageCount - 1}
            onClick={() => setPage(currentPage + 1)}
          >
            下一页
          </Button>
        </div>
      ) : null}
    </div>
  )
}
