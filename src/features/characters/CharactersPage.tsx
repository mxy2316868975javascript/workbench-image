import { BookUser, Search, Sparkles, Wand2 } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { SettingsButton } from '@/app/layout/SettingsButton'
import { useImageViewer, type ViewerImage } from '@/components/image-viewer'
import { Badge, Button, EmptyState, Input, Modal, PageHeader, Spinner } from '@/components/ui'
import { exportCharacterLibrary, importCharacterLibrary } from '@/lib/backup/characters'
import { buildImagePrompt, buildShotPrompt, type CharacterCard, type CharacterImport } from '@/lib/characters'
import { cn } from '@/lib/cn'
import { messageOf } from '@/lib/errors'
import { useAppStore } from '@/store/appStore'
import { CharacterEditor } from './components/CharacterEditor'
import { CharacterTile } from './components/CharacterTile'
import { ImportDialog } from './components/ImportDialog'
import { PromptStudioDialog } from './components/PromptStudioDialog'
import { seedBuiltinCharacters } from './seed'
import { useCharacters } from './useCharacters'

type CharacterFilter = 'all' | 'favorite' | 'archived'

type EditorState = { card: CharacterCard } | { card: null; importData: CharacterImport }

const FILTERS: Array<{ value: CharacterFilter; label: string }> = [
  { value: 'all', label: '全部' },
  { value: 'favorite', label: '收藏' },
  { value: 'archived', label: '归档' },
]

export function CharactersPage() {
  const characters = useCharacters()
  const pushToast = useAppStore((state) => state.pushToast)
  const viewer = useImageViewer()

  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<CharacterFilter>('all')
  const [editor, setEditor] = useState<EditorState | null>(null)
  const [importOpen, setImportOpen] = useState(false)
  const [promptStudioOpen, setPromptStudioOpen] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<CharacterCard | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [libraryBusy, setLibraryBusy] = useState(false)
  const libraryInput = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    let alive = true
    void seedBuiltinCharacters()
      .then((added) => {
        if (alive && added > 0) void characters.reload()
      })
      .catch((cause) => console.warn('[角色卡] 内置角色注入失败', cause))
    return () => {
      alive = false
    }
  }, [characters.reload])

  const counts = useMemo(
    () => ({
      all: characters.items.filter((card) => card.archived !== 1).length,
      favorite: characters.items.filter((card) => card.favorite && card.archived !== 1).length,
      archived: characters.items.filter((card) => card.archived === 1).length,
    }),
    [characters.items],
  )

  const visible = useMemo(() => {
    const keyword = query.trim().toLowerCase()

    return characters.items.filter((card) => {
      if (filter === 'all' && card.archived === 1) return false
      if (filter === 'favorite' && (!card.favorite || card.archived === 1)) return false
      if (filter === 'archived' && card.archived !== 1) return false
      if (!keyword) return true

      return [
        card.name,
        card.species,
        card.markers,
        card.notes,
        card.persona.personality,
        card.persona.voice,
        card.persona.background,
        ...card.persona.boundaries,
        ...card.tags,
      ].some((value) => value.toLowerCase().includes(keyword))
    })
  }, [characters.items, filter, query])

  const coverImages = useMemo(() => {
    const items: ViewerImage[] = []
    for (const card of visible) {
      const src = characters.covers[card.id]
      if (!src) continue
      items.push({
        id: card.id,
        src,
        title: card.name,
        alt: `${card.name} 封面`,
        downloadName: `${card.name}-封面`,
      })
    }
    return items
  }, [visible, characters.covers])

  const previewCover = (cardId: string) => {
    const index = coverImages.findIndex((image) => image.id === cardId)
    if (index < 0) return
    viewer.open(coverImages, index)
  }

  const copyPrompt = async (card: CharacterCard) => {
    const shot = card.shots.find((item) => item.role === 'cover') ?? card.shots[0]
    const text = shot ? buildShotPrompt(card, shot) : buildImagePrompt(card, '')
    try {
      await navigator.clipboard.writeText(text)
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

  const handleExportLibrary = async () => {
    if (libraryBusy) return
    setLibraryBusy(true)
    try {
      await exportCharacterLibrary()
      pushToast('success', '角色库已导出')
    } catch (cause) {
      pushToast('error', `导出失败：${messageOf(cause)}`)
    } finally {
      setLibraryBusy(false)
    }
  }

  const handleImportLibrary = async (file: File | null) => {
    if (!file || libraryBusy) return
    setLibraryBusy(true)
    try {
      const count = await importCharacterLibrary(file)
      await characters.reload()
      pushToast('success', `已导入 ${count} 张角色卡`)
    } catch (cause) {
      pushToast('error', `导入失败：${messageOf(cause)}`)
    } finally {
      setLibraryBusy(false)
    }
  }

  const handleEditorSaved = () => {
    if (!editor) return
    pushToast('success', editor.card ? '角色卡已更新' : '角色卡已创建')
    setEditor(null)
  }

  const handlePromptStudioSaved = () => {
    pushToast('success', '角色卡已创建')
    setPromptStudioOpen(false)
  }

  return (
    <div className="flex h-full min-h-0 w-full flex-col overflow-hidden">
      <PageHeader
        icon={<BookUser className="h-4 w-4" />}
        title="角色资产库"
        badges={<Badge>{characters.items.length} 张</Badge>}
        actions={
          <>
            <Button variant="secondary" onClick={() => void handleExportLibrary()} loading={libraryBusy}>
              导出角色库
            </Button>
            <Button variant="secondary" onClick={() => libraryInput.current?.click()} disabled={libraryBusy}>
              导入角色库
            </Button>
            <input
              ref={libraryInput}
              type="file"
              accept=".zip,application/zip"
              className="hidden"
              onChange={(event) => {
                const file = event.target.files?.[0] ?? null
                event.target.value = ''
                void handleImportLibrary(file)
              }}
            />
            <Button
              variant="secondary"
              onClick={() => setPromptStudioOpen(true)}
              leftIcon={<Wand2 className="h-4 w-4" />}
            >
              提示词生图
            </Button>
            <Button variant="primary" onClick={() => setImportOpen(true)} leftIcon={<Sparkles className="h-4 w-4" />}>
              从链接提取
            </Button>
            <SettingsButton />
          </>
        }
      />

      <div data-app-scroll className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
        <div className="flex flex-col gap-5">
          <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-panel px-3.5 py-2.5">
            <div className="relative w-full sm:w-80">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-3" />
              <Input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="搜索角色名、物种、标志物、标签…"
                className="h-8 pl-8.5 text-xs"
                aria-label="搜索角色卡"
              />
            </div>

            <div className="flex items-center gap-1 rounded-xl border border-line bg-bg/60 p-1">
              {FILTERS.map((item) => (
                <button
                  key={item.value}
                  type="button"
                  onClick={() => setFilter(item.value)}
                  aria-pressed={filter === item.value}
                  className={cn(
                    'cursor-pointer rounded-lg px-2.5 py-1 text-xs font-medium transition-colors',
                    filter === item.value ? 'bg-accent-soft text-accent' : 'text-ink-3 hover:bg-hover hover:text-ink',
                  )}
                >
                  {item.label} <span className="ml-0.5 font-mono text-[11px] opacity-80">{counts[item.value]}</span>
                </button>
              ))}
            </div>
          </section>

          {characters.error ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-danger/35 bg-danger-soft px-3.5 py-2.5 text-xs text-danger">
              <span>{characters.error}</span>
              <Button size="sm" variant="ghost" onClick={() => void characters.reload()}>
                重试
              </Button>
            </div>
          ) : null}

          {characters.status === 'loading' ? (
            <div className="flex items-center gap-2 py-8 text-xs text-ink-3">
              <Spinner className="h-4 w-4" />
              正在读取本地角色卡…
            </div>
          ) : null}

          {characters.status === 'ready' && characters.items.length === 0 ? (
            <EmptyState
              icon={<BookUser className="h-6 w-6" />}
              title="还没有角色卡"
              description="从链接提取一张角色卡，自动读取配图并生成比例、色板和画风。静态环境可在弹窗底部手动粘贴 JSON。"
              action={
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <Button
                    variant="secondary"
                    onClick={() => setPromptStudioOpen(true)}
                    leftIcon={<Wand2 className="h-4 w-4" />}
                  >
                    提示词生图
                  </Button>
                  <Button
                    variant="primary"
                    onClick={() => setImportOpen(true)}
                    leftIcon={<Sparkles className="h-4 w-4" />}
                  >
                    从链接提取
                  </Button>
                </div>
              }
            />
          ) : null}

          {characters.status === 'ready' && characters.items.length > 0 && visible.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-line bg-panel/50 px-4 py-10 text-center text-xs text-ink-3">
              当前筛选下没有角色卡，换个关键词或切回「全部」。
            </p>
          ) : null}

          {visible.length > 0 ? (
            <div className="character-grid">
              {visible.map((card) => (
                <CharacterTile
                  key={card.id}
                  card={card}
                  coverUrl={characters.covers[card.id] ?? null}
                  busy={busyId === card.id}
                  onEdit={() => setEditor({ card })}
                  onCopyPrompt={() => void copyPrompt(card)}
                  onDuplicate={() =>
                    void runAction(card, () => characters.duplicate(card.id), `已复制「${card.name}」`)
                  }
                  onToggleFavorite={() =>
                    void runAction(card, () => characters.toggleFavorite(card), card.favorite ? '已取消收藏' : '已收藏')
                  }
                  onToggleArchived={() =>
                    void runAction(
                      card,
                      () => characters.toggleArchived(card),
                      card.archived === 1 ? '已恢复' : '已归档',
                    )
                  }
                  onDelete={() => setDeleteTarget(card)}
                  onPreviewCover={() => previewCover(card.id)}
                />
              ))}
            </div>
          ) : null}
        </div>
      </div>

      {editor ? (
        editor.card ? (
          <CharacterEditor
            key={editor.card.id}
            card={editor.card}
            onSave={characters.save}
            onSaved={handleEditorSaved}
            onClose={() => setEditor(null)}
          />
        ) : (
          <CharacterEditor
            key={`import-${editor.importData.source.url || 'manual'}`}
            card={null}
            importData={editor.importData}
            onSave={characters.save}
            onSaved={handleEditorSaved}
            onClose={() => setEditor(null)}
          />
        )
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

      {promptStudioOpen ? (
        <PromptStudioDialog
          onClose={() => setPromptStudioOpen(false)}
          onSave={characters.save}
          onSaved={handlePromptStudioSaved}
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
              确认删除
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
