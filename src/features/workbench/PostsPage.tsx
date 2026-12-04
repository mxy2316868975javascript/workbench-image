import { ArrowRight, FileText, Plus } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Badge, Button, EmptyState, Spinner } from '@/components/ui'
import type { ContentPost } from '@/lib/content/types'
import { useAppStore } from '@/store/appStore'
import { NewPostDialog } from './components/NewPostDialog'
import { PANEL_IMAGE_STATUS_META } from './components/PageSequence'
import {
  type CreatePostInput,
  POST_STATUS_META,
  useWorkbenchStore,
  type WorkbenchCharacterOption,
} from './useWorkbenchStore'

export interface PostsPageProps {
  posts?: ContentPost[]
  characters?: WorkbenchCharacterOption[]
  loading?: boolean
  error?: string | null
  onCreate?: (input: CreatePostInput) => Promise<void>
  onOpen?: (postId: string) => void
  onRetry?: () => void
}

function formatDate(timestamp: number): string {
  return new Intl.DateTimeFormat('zh-CN', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(timestamp))
}

export function PostsPage({
  posts,
  characters,
  loading = false,
  error = null,
  onCreate,
  onOpen,
  onRetry,
}: PostsPageProps) {
  const pushToast = useAppStore((state) => state.pushToast)
  const apiConfigured = useWorkbenchStore((state) => state.apiConfigured)
  const storePosts = useWorkbenchStore((state) => state.posts)
  const postsLoading = useWorkbenchStore((state) => state.postsLoading)
  const postsError = useWorkbenchStore((state) => state.postsError)
  const postsAreSample = useWorkbenchStore((state) => state.postsAreSample)
  const loadPosts = useWorkbenchStore((state) => state.loadPosts)
  const storeCharacters = useWorkbenchStore((state) => state.characters)
  const charactersLoading = useWorkbenchStore((state) => state.charactersLoading)
  const charactersError = useWorkbenchStore((state) => state.charactersError)
  const loadCharacters = useWorkbenchStore((state) => state.loadCharacters)
  const createPost = useWorkbenchStore((state) => state.createPost)
  const [dialogOpen, setDialogOpen] = useState(false)

  useEffect(() => {
    if (posts === undefined && apiConfigured) void loadPosts()
  }, [posts, apiConfigured, loadPosts])

  useEffect(() => {
    if (characters === undefined && apiConfigured) void loadCharacters()
  }, [characters, apiConfigured, loadCharacters])

  const items = posts ?? storePosts
  const isSample = posts === undefined && postsAreSample
  const effectiveError = error ?? (posts === undefined ? postsError : null)
  const effectiveLoading = loading || (posts === undefined && postsLoading)
  const canRetry = Boolean(onRetry) || (posts === undefined && apiConfigured)

  const handleRetry = () => {
    if (onRetry) {
      onRetry()
      return
    }
    if (posts === undefined && apiConfigured) void loadPosts()
  }

  const handleCreate = async (input: CreatePostInput) => {
    if (onCreate) {
      await onCreate(input)
    } else {
      await createPost(input)
    }
    pushToast('success', `已创建「${input.title}」`)
  }

  const handleOpen = (post: ContentPost) => {
    if (onOpen) {
      onOpen(post.id)
      return
    }
    pushToast('error', `打开「${post.title}」的路由尚未接入（TODO integration: /posts/:id）`)
  }

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-5 px-4 py-5 sm:px-6 sm:py-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-lg font-semibold text-ink">图文内容</h1>
            <Badge>{items.length} 篇</Badge>
            {isSample ? <Badge tone="warn">示例数据</Badge> : null}
          </div>
          <p className="mt-1 text-xs leading-5 text-ink-3">
            从选题、剧本、页面规划到画面脚本和导出包，一条图文在一个工作台完成。
          </p>
        </div>

        <Button
          className="min-h-11"
          variant="primary"
          leftIcon={<Plus className="h-4 w-4" />}
          onClick={() => setDialogOpen(true)}
        >
          新建图文
        </Button>
      </header>

      {effectiveError ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-danger/35 bg-danger-soft px-3.5 py-2.5 text-xs text-danger">
          <span className="min-w-0">{effectiveError}</span>
          {canRetry ? (
            <Button size="sm" variant="ghost" className="min-h-11" onClick={handleRetry}>
              重试
            </Button>
          ) : null}
        </div>
      ) : null}

      {effectiveLoading ? (
        <div className="flex items-center gap-2 text-xs text-ink-3">
          <Spinner className="h-4 w-4" />
          正在读取图文…
        </div>
      ) : null}

      {!effectiveLoading && items.length === 0 ? (
        <EmptyState
          icon={<FileText className="h-6 w-6" />}
          title="还没有图文"
          description="先建一条图文，写剧本、规划页面，再把每页画面和文字排进 1080×1440 画布。"
          action={
            <Button
              className="min-h-11"
              variant="primary"
              leftIcon={<Plus className="h-4 w-4" />}
              onClick={() => setDialogOpen(true)}
            >
              新建图文
            </Button>
          }
        />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {items.map((post) => {
            const statusMeta = POST_STATUS_META[post.status]
            const cover = [...post.pages].sort((left, right) => left.order - right.order)[0] ?? null
            const coverPanels = cover ? cover.panels.slice(0, 2) : []

            return (
              <button
                key={post.id}
                type="button"
                onClick={() => handleOpen(post)}
                className="group flex min-h-11 w-full cursor-pointer flex-col gap-3 rounded-2xl border border-line bg-panel/80 p-3 text-left transition-colors hover:border-accent/45 hover:bg-hover sm:flex-row"
              >
                <span className="flex h-16 shrink-0 flex-col gap-1 rounded-xl border border-line bg-subtle/60 p-1.5 sm:h-auto sm:w-24">
                  {coverPanels.length > 0 ? (
                    coverPanels.map((panel, index) => {
                      const panelMeta = PANEL_IMAGE_STATUS_META[panel.status]
                      return (
                        <span
                          key={panel.id}
                          className="flex min-h-6 flex-1 items-center justify-center rounded-md border border-line/70 bg-bg/70 px-1 text-[9px] text-ink-3"
                        >
                          格 {index + 1} · {panelMeta.label}
                        </span>
                      )
                    })
                  ) : (
                    <span className="flex min-h-12 flex-1 items-center justify-center text-[9px] text-ink-3">空白</span>
                  )}
                </span>

                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="min-w-0 flex-1 truncate text-sm font-semibold text-ink">{post.title}</span>
                    <Badge tone={statusMeta.tone}>{statusMeta.label}</Badge>
                  </span>

                  <span className="mt-1 block text-[11px] text-ink-3">
                    {post.pagePlan.length} 页规划 · {post.pages.length} 个页面 · 更新于 {formatDate(post.updatedAt)}
                  </span>

                  <span className="mt-2 line-clamp-2 text-xs leading-5 text-ink-2">
                    {post.script.hook || post.caption || '尚未填写剧本'}
                  </span>

                  <span className="mt-2 flex flex-wrap items-center gap-1.5">
                    {post.tags.slice(0, 4).map((tag) => (
                      <span
                        key={tag}
                        className="rounded-md border border-line bg-subtle/70 px-1.5 py-0.5 text-[10px] text-ink-3"
                      >
                        {tag}
                      </span>
                    ))}
                    {post.tags.length > 4 ? (
                      <span className="text-[10px] text-ink-3">+{post.tags.length - 4}</span>
                    ) : null}
                  </span>

                  <span className="mt-2 inline-flex items-center gap-1 text-[11px] font-medium text-accent">
                    打开工作台
                    <ArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" />
                  </span>
                </span>
              </button>
            )
          })}
        </div>
      )}

      <NewPostDialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        onCreate={handleCreate}
        characters={characters ?? storeCharacters}
        charactersLoading={characters === undefined ? charactersLoading : false}
        charactersError={characters === undefined ? charactersError : null}
      />
    </div>
  )
}
