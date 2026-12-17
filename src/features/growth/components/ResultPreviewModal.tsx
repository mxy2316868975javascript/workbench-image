import { Copy } from 'lucide-react'
import { useImageViewer } from '@/components/image-viewer'
import { Button, Modal } from '@/components/ui'
import { growthPostBasename, growthProjectTitle } from '@/lib/growth/export'
import { scheduleRows } from '@/lib/growth/schedule'
import type { GrowthDraft } from '@/lib/growth/types'

export function GrowthPreviewModal({
  open,
  draft,
  logoUrl,
  postImages,
  onClose,
  onCopy,
}: {
  open: boolean
  draft: GrowthDraft
  logoUrl: string | null
  postImages: Record<string, string>
  onClose: () => void
  onCopy: (text: string) => void
}) {
  const viewer = useImageViewer()
  const rows = scheduleRows(draft)
  const postIndex = new Map(draft.posts.map((post, index) => [post.id, index]))

  return (
    <Modal
      open={open}
      title={growthProjectTitle(draft)}
      description="排期、文案与配图预览"
      onClose={onClose}
      widthClassName="max-w-3xl"
    >
      <div className="max-h-[70vh] space-y-4 overflow-y-auto pr-1">
        {logoUrl || draft.logoImageId ? (
          <div className="flex items-center gap-3 rounded-lg border border-line bg-bg/40 p-3">
            {logoUrl ? <img src={logoUrl} alt="账号 logo" className="h-14 w-14 rounded-lg object-cover" /> : null}
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-ink">{draft.account?.displayName}</p>
              <p className="text-[11px] text-ink-3">@{draft.account?.username}</p>
              <p className="mt-0.5 line-clamp-2 text-[11px] text-ink-2">{draft.account?.bio}</p>
            </div>
          </div>
        ) : null}

        {rows.length > 0 ? (
          <div className="space-y-3">
            {rows.map((row) => {
              const post = row.post
              if (!post) return null
              const index = postIndex.get(post.id) ?? 0
              const url = postImages[post.id] ?? null
              return (
                <article key={post.id} className="rounded-lg border border-line bg-bg/40 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[11px] font-medium text-ink">
                      第 {row.day} 天 · {row.date} {row.time}
                    </p>
                    <span className="font-mono text-[10px] text-ink-3">{growthPostBasename(index)}</span>
                  </div>
                  <div className="mt-2 flex gap-3">
                    {url ? (
                      <button
                        type="button"
                        className="shrink-0 overflow-hidden rounded-lg border border-line"
                        onClick={() =>
                          viewer.open([{ id: post.id, src: url, alt: post.hook, title: post.hook.slice(0, 40) }], 0)
                        }
                      >
                        <img src={url} alt={post.hook} className="h-24 w-24 object-cover" />
                      </button>
                    ) : null}
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-medium text-ink">{post.hook}</p>
                      <p className="mt-1 whitespace-pre-wrap text-[11px] leading-5 text-ink-2">{post.caption}</p>
                      <div className="mt-1.5 rounded-md border border-line/60 bg-panel/40 p-1.5 text-[10px] leading-4 text-ink-3">
                        <p className="text-ink-2">{post.imageTitle}</p>
                        {post.imageSubtitle ? <p>{post.imageSubtitle}</p> : null}
                        {post.imagePoints.some((point) => point.trim()) ? (
                          <ul className="mt-1 space-y-0.5">
                            {post.imagePoints
                              .map((point) => point.trim())
                              .filter(Boolean)
                              .map((point) => (
                                <li key={point}>· {point}</li>
                              ))}
                          </ul>
                        ) : null}
                      </div>
                      <p className="mt-1.5 text-[10px] text-info">{post.tags.map((tag) => `#${tag}`).join(' ')}</p>
                      <p className="mt-1 text-[10px] text-ink-3">{post.cta}</p>
                    </div>
                  </div>
                  <div className="mt-2 flex justify-end">
                    <Button
                      size="sm"
                      variant="ghost"
                      leftIcon={<Copy className="h-3.5 w-3.5" />}
                      onClick={() =>
                        onCopy(
                          `${post.hook}\n\n${post.caption}\n\n${post.tags.map((tag) => `#${tag}`).join(' ')}\n\n${post.cta}`,
                        )
                      }
                    >
                      复制文案
                    </Button>
                  </div>
                </article>
              )
            })}
          </div>
        ) : (
          <p className="text-xs text-ink-3">还没有排期，先在「排期导出」节点生成排期。</p>
        )}
      </div>
    </Modal>
  )
}
