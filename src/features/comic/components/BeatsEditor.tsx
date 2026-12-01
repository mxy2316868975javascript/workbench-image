import { Plus, Trash2 } from 'lucide-react'
import { Badge, Button, IconButton, Input, Select, Textarea } from '@/components/ui'
import { BEAT_PURPOSES, createComicId, MAX_PAGES, type StoryBeat } from '@/lib/comic'

interface BeatsEditorProps {
  beats: StoryBeat[]
  onChange: (beats: StoryBeat[]) => void
}

export function BeatsEditor({ beats, onChange }: BeatsEditorProps) {
  const update = (index: number, patch: Partial<StoryBeat>) => {
    onChange(beats.map((beat, beatIndex) => (beatIndex === index ? { ...beat, ...patch } : beat)))
  }

  const remove = (index: number) => {
    onChange(beats.filter((_, beatIndex) => beatIndex !== index))
  }

  const add = () => {
    onChange([
      ...beats,
      {
        id: createComicId('beat'),
        purpose: 'example',
        summary: '',
        emotion: '',
      },
    ])
  }

  return (
    <div className="space-y-2">
      {beats.map((beat, index) => (
        <div key={beat.id} className="rounded-lg border border-line bg-subtle/30 p-3">
          <div className="flex flex-wrap items-center gap-2">
            <Badge>{index + 1}</Badge>
            <Select
              className="min-h-11 w-28"
              aria-label={`第 ${index + 1} 个转折的作用`}
              value={beat.purpose}
              onChange={(event) => update(index, { purpose: event.target.value as StoryBeat['purpose'] })}
            >
              {BEAT_PURPOSES.map((purpose) => (
                <option key={purpose.value} value={purpose.value}>
                  {purpose.label}
                </option>
              ))}
            </Select>
            <Input
              className="min-h-11 min-w-32 flex-1"
              aria-label={`第 ${index + 1} 个转折的情绪`}
              maxLength={80}
              value={beat.emotion}
              onChange={(event) => update(index, { emotion: event.target.value })}
              placeholder="情绪"
            />
            <IconButton className="min-h-11 min-w-11" size="sm" label="删除这个转折" onClick={() => remove(index)}>
              <Trash2 className="h-3.5 w-3.5" />
            </IconButton>
          </div>
          <Textarea
            className="mt-2 min-h-16 text-xs"
            aria-label={`第 ${index + 1} 个转折的内容`}
            maxLength={300}
            value={beat.summary}
            onChange={(event) => update(index, { summary: event.target.value })}
            placeholder="这个转折讲什么"
          />
        </div>
      ))}

      <Button
        className="min-h-11"
        disabled={beats.length >= MAX_PAGES}
        size="sm"
        variant="ghost"
        onClick={add}
        leftIcon={<Plus className="h-3.5 w-3.5" />}
      >
        添加转折
      </Button>
    </div>
  )
}
