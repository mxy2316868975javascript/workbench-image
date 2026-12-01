import { Plus, Trash2 } from 'lucide-react'
import { Badge, Button, IconButton, Input, Textarea } from '@/components/ui'
import { createComicId, MAX_PAGES, type PagePlanItem, type StoryBeat } from '@/lib/comic'

interface PagePlanEditorProps {
  pages: PagePlanItem[]
  beats: StoryBeat[]
  onChange: (pages: PagePlanItem[]) => void
}

export function PagePlanEditor({ pages, beats, onChange }: PagePlanEditorProps) {
  const update = (index: number, patch: Partial<PagePlanItem>) => {
    onChange(pages.map((page, pageIndex) => (pageIndex === index ? { ...page, ...patch } : page)))
  }

  const toggleBeat = (index: number, beatId: string) => {
    const page = pages[index]
    if (!page) return
    const beatIds = page.beatIds.includes(beatId)
      ? page.beatIds.filter((id) => id !== beatId)
      : [...page.beatIds, beatId]
    update(index, { beatIds })
  }

  const remove = (index: number) => {
    onChange(pages.filter((_, pageIndex) => pageIndex !== index))
  }

  const add = () => {
    onChange([
      ...pages,
      {
        id: createComicId('page'),
        beatIds: [],
        title: '',
        goal: '',
      },
    ])
  }

  return (
    <div className="space-y-2">
      {pages.map((page, index) => (
        <div key={page.id} className="rounded-lg border border-line bg-subtle/30 p-3">
          <div className="flex flex-wrap items-center gap-2">
            <Badge>{index + 1}</Badge>
            <Input
              className="min-h-11 min-w-40 flex-1"
              aria-label={`第 ${index + 1} 页主题`}
              maxLength={120}
              value={page.title}
              onChange={(event) => update(index, { title: event.target.value })}
              placeholder="页面主题"
            />
            <IconButton className="min-h-11 min-w-11" size="sm" label="删除这一页" onClick={() => remove(index)}>
              <Trash2 className="h-3.5 w-3.5" />
            </IconButton>
          </div>

          <Textarea
            className="mt-2 min-h-16 text-xs"
            aria-label={`第 ${index + 1} 页目标`}
            maxLength={240}
            value={page.goal}
            onChange={(event) => update(index, { goal: event.target.value })}
            placeholder="这一页要完成什么"
          />

          {page.beatIds.some((id) => !beats.some((beat) => beat.id === id)) && (
            <Button
              className="mt-2 min-h-11"
              size="sm"
              onClick={() =>
                update(index, { beatIds: page.beatIds.filter((id) => beats.some((beat) => beat.id === id)) })
              }
            >
              清除已删除的转折关联
            </Button>
          )}
          {beats.length > 0 ? (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {beats.map((beat) => (
                <label
                  key={beat.id}
                  className="flex min-h-11 cursor-pointer items-center gap-1.5 rounded-md border border-line px-2 py-1 text-[11px] text-ink-2 transition-colors hover:bg-hover"
                >
                  <input
                    type="checkbox"
                    className="h-3 w-3"
                    checked={page.beatIds.includes(beat.id)}
                    onChange={() => toggleBeat(index, beat.id)}
                  />
                  <span className="max-w-48 truncate" title={beat.summary}>
                    {beat.emotion ? `${beat.emotion} · ` : ''}
                    {beat.summary || '未命名转折'}
                  </span>
                </label>
              ))}
            </div>
          ) : (
            <p className="mt-2 text-[11px] text-ink-3">还没有转折，可以先写页面主题和目标。</p>
          )}
        </div>
      ))}

      <Button
        className="min-h-11"
        disabled={pages.length >= MAX_PAGES}
        size="sm"
        variant="ghost"
        onClick={add}
        leftIcon={<Plus className="h-3.5 w-3.5" />}
      >
        添加页面
      </Button>
    </div>
  )
}
