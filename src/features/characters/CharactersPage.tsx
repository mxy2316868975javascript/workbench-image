import { BookUser, Plus, Search, Sparkles } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Badge, Button, EmptyState, Input, Modal, Spinner } from '@/components/ui'
import { buildImagePrompt, type CharacterCard, type CharacterImport } from '@/lib/characters'
import { cn } from '@/lib/cn'
import { messageOf } from '@/lib/errors'
import { useAppStore } from '@/store/appStore'
import { CharacterEditor } from './components/CharacterEditor'
import { CharacterTile } from './components/CharacterTile'
import { ImportDialog } from './components/ImportDialog'
import { useCharacters } from './useCharacters'

type CharacterFilter = 'all' | 'favorite' | 'archived'

const FILTERS: Array<{ value: CharacterFilter; label: string }> = [
  { value: 'all', label: '全部' },
  { value: 'favorite', label: '收藏' },
  { value: 'archived', label: '归档' },
]

export function CharactersPage() {
  const characters = useCharacters()
  const pushToast = useAppStore((state) => state.pushToast)

  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<CharacterFilter>('all')
  const [editor, setEditor] = useState<{ card: CharacterCard | null; importData?: CharacterImport } | null>(null)
  const [importOpen, setImportOpen] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<CharacterCard | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [seeding, setSeeding] = useState(false)

  const counts = useMemo(
    () => ({
      all: characters.items.length,
      favorite: characters.items.filter((card) => card.favorite).length,
      archived: characters.items.filter((card) => card.archived === 1).length,
    }),
    [characters.items],
  )

  const visible = useMemo(() => {
    const keyword = query.trim().toLowerCase()

    return characters.items.filter((card) => {
      if (filter === 'favorite' && !card.favorite) return false
      if (filter === 'archived' && card.archived !== 1) return false
      if (!keyword) return true

      return [card.name, card.species, card.markers, card.notes, ...card.tags].some((value) =>
        value.toLowerCase().includes(keyword),
      )
    })
  }, [characters.items, filter, query])

  const copyPrompt = async (card: CharacterCard) => {
    try {
      await navigator.clipboard.writeText(buildImagePrompt(card, ''))
      pushToast('success', `已复制「${card.name}」的提示词`)
    } catch {
      pushToast('error', '剪贴板不可用，请打开编辑页手动复制')
    }
  }

  const runAction = async (card: CharacterCard, action: () => Promise<void>, successMessage: string) => {
    setBusyId(card.id)
    try {
      await action()
      pushToast('success', successMessage)
    } catch (cause) {
      pushToast('error', messageOf(cause))
    } finally {
      setBusyId(null)
    }
  }

  const handleSeed = async () => {
    setSeeding(true)
    try {
      const count = await characters.seed()
      pushToast(count > 0 ? 'success' : 'error', count > 0 ? `已载入 ${count} 张示例角色卡` : '已有角色卡，未写入示例')
    } catch (cause) {
      pushToast('error', messageOf(cause))
    } finally {
      setSeeding(false)
    }
  }

  const handleDelete = async () => {
    if (!deleteTarget) return

    setBusyId(deleteTarget.id)
    try {
      await characters.remove(deleteTarget.id)
      pushToast('success', '角色卡已删除')
      setDeleteTarget(null)
    } catch (cause) {
      pushToast('error', messageOf(cause))
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-5 px-6 py-8">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-semibold text-ink">角色卡</h1>
            <Badge>{characters.items.length} 张</Badge>
          </div>
          <p className="max-w-2xl text-xs leading-5 text-ink-3">
            角色卡是本地资产，只写角色固有设定和出图画风。换角色时只替换这一块，场景、镜头和构图保持不变。数据存在浏览器
            IndexedDB。
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" onClick={() => setImportOpen(true)} leftIcon={<Sparkles className="h-4 w-4" />}>
            从链接创建
          </Button>
          <Button variant="primary" onClick={() => setEditor({ card: null })} leftIcon={<Plus className="h-4 w-4" />}>
            新建角色卡
          </Button>
        </div>
      </header>

      <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-panel px-3 py-2.5">
        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-3" />
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="搜索名称、物种、标签"
            className="pl-8"
            aria-label="搜索角色卡"
          />
        </div>

        <div className="flex items-center gap-0.5 rounded-lg border border-line p-0.5">
          {FILTERS.map((item) => (
            <button
              key={item.value}
              type="button"
              onClick={() => setFilter(item.value)}
              aria-pressed={filter === item.value}
              className={cn(
                'cursor-pointer rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors',
                filter === item.value ? 'bg-accent-soft text-accent' : 'text-ink-3 hover:bg-hover hover:text-ink',
              )}
            >
              {item.label} {counts[item.value]}
            </button>
          ))}
        </div>
      </section>

      {characters.error ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-danger-soft px-3 py-2 text-[11px] leading-5 text-danger">
          <span>{characters.error}</span>
          <Button size="sm" variant="ghost" onClick={() => void characters.reload()}>
            重试
          </Button>
        </div>
      ) : null}

      {characters.status === 'loading' ? (
        <div className="flex items-center gap-2 text-xs text-ink-3">
          <Spinner className="h-4 w-4" />
          正在读取本地角色卡
        </div>
      ) : null}

      {characters.status === 'ready' && characters.items.length === 0 ? (
        <EmptyState
          icon={<BookUser className="h-8 w-8" />}
          title="还没有角色卡"
          description="新建一张，或先载入示例看看字段结构。示例来自参考文章里的两只拟人鹅。"
          action={
            <div className="flex flex-wrap items-center justify-center gap-2">
              <Button
                variant="primary"
                onClick={() => setEditor({ card: null })}
                leftIcon={<Plus className="h-4 w-4" />}
              >
                新建角色卡
              </Button>
              <Button onClick={() => void handleSeed()} loading={seeding}>
                载入示例
              </Button>
            </div>
          }
        />
      ) : null}

      {characters.status === 'ready' && characters.items.length > 0 && visible.length === 0 ? (
        <p className="rounded-xl border border-dashed border-line bg-subtle/40 px-4 py-8 text-center text-xs text-ink-3">
          没有匹配的角色卡，换个关键词或切回全部。
        </p>
      ) : null}

      {visible.length > 0 ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {visible.map((card) => (
            <CharacterTile
              key={card.id}
              card={card}
              coverUrl={characters.covers[card.id] ?? null}
              busy={busyId === card.id}
              onEdit={() => setEditor({ card })}
              onCopyPrompt={() => void copyPrompt(card)}
              onDuplicate={() => void runAction(card, () => characters.duplicate(card.id), `已复制「${card.name}」`)}
              onToggleFavorite={() =>
                void runAction(card, () => characters.toggleFavorite(card), card.favorite ? '已取消收藏' : '已收藏')
              }
              onToggleArchived={() =>
                void runAction(card, () => characters.toggleArchived(card), card.archived === 1 ? '已恢复' : '已归档')
              }
              onDelete={() => setDeleteTarget(card)}
            />
          ))}
        </div>
      ) : null}

      {editor ? (
        <CharacterEditor
          key={editor.card?.id ?? 'new'}
          card={editor.card}
          importData={editor.importData}
          onSave={characters.save}
          onSaved={() => {
            pushToast('success', editor.card ? '角色卡已更新' : '角色卡已创建')
            setEditor(null)
          }}
          onClose={() => setEditor(null)}
        />
      ) : null}

      {importOpen ? (
        <ImportDialog
          onClose={() => setImportOpen(false)}
          onParsed={(data) => {
            setImportOpen(false)
            setEditor({ card: null, importData: data })
          }}
        />
      ) : null}

      <Modal
        open={deleteTarget !== null}
        title="删除角色卡"
        onClose={() => setDeleteTarget(null)}
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleteTarget(null)} disabled={busyId !== null}>
              取消
            </Button>
            <Button
              variant="danger"
              onClick={() => void handleDelete()}
              loading={busyId !== null && busyId === deleteTarget?.id}
            >
              删除
            </Button>
          </>
        }
      >
        <p className="text-xs leading-6 text-ink-2">
          确定删除「{deleteTarget?.name}」？封面和参考图会一起删除，无法恢复。
        </p>
      </Modal>
    </div>
  )
}
