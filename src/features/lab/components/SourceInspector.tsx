import { Link2, Sparkles, Square } from 'lucide-react'
import { Badge, Button, Field, Input, Textarea } from '@/components/ui'
import { CONTENT_TYPE_LABELS } from '@/lib/noteContent'
import { useLabFlowStore } from '../useLabFlowStore'

export function SourceInspector() {
  const state = useLabFlowStore()
  const busy = Boolean(state.running)

  return (
    <div className="space-y-3">
      <div className="flex items-start gap-2 rounded-xl border border-line bg-subtle/50 p-3">
        <Link2 className="mt-0.5 h-4 w-4 shrink-0 text-ink-3" />
        <p className="text-[11px] leading-5 text-ink-2">
          贴小红书链接后，先读取分享页和配图，再交给视觉模型逐图解析。没有链接时可以直接粘贴文案。
        </p>
      </div>

      <Field label="小红书链接">
        <Input
          className="h-10 text-xs"
          value={state.link}
          disabled={busy}
          onChange={(event) => state.setLink(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault()
              void state.parse()
            }
          }}
          placeholder="https://xhslink.cn/..."
          aria-label="小红书链接"
        />
      </Field>

      <div className="flex flex-wrap gap-2">
        <Button
          variant="primary"
          loading={state.running === 'parse'}
          disabled={busy || !state.link.trim()}
          onClick={() => void state.parse()}
          leftIcon={<Sparkles className="h-3.5 w-3.5" />}
        >
          {state.note ? '重新解析' : '解析链接'}
        </Button>
        {state.running ? (
          <Button size="sm" onClick={state.stop} leftIcon={<Square className="h-3.5 w-3.5" />}>
            停止
          </Button>
        ) : null}
      </div>

      {state.note ? (
        <div className="rounded-xl border border-line bg-subtle/40 p-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-semibold text-ink">{state.note.title || '未命名笔记'}</span>
            {state.note.author ? <span className="text-[11px] text-ink-3">@{state.note.author}</span> : null}
            <Badge tone="muted">{state.note.images.length} 张图</Badge>
            {state.content ? (
              <Badge tone="accent">{CONTENT_TYPE_LABELS[state.content.structure.contentType]}</Badge>
            ) : null}
          </div>
          {state.note.tags.length > 0 ? (
            <div className="mt-1.5 flex flex-wrap gap-1">
              {state.note.tags.slice(0, 8).map((tag) => (
                <Badge key={tag} tone="muted">
                  {tag}
                </Badge>
              ))}
            </div>
          ) : null}
          {state.note.desc ? (
            <p className="mt-2 line-clamp-3 text-[11px] leading-4 text-ink-2">{state.note.desc}</p>
          ) : null}
        </div>
      ) : null}

      <details className="rounded-xl border border-line bg-panel p-3" open={!state.note && !state.content}>
        <summary className="cursor-pointer text-xs font-medium text-ink-2">手动文案</summary>
        <p className="mt-1 text-[10px] leading-4 text-ink-3">
          解析失败或没有链接时，直接粘贴文案。系统只断句，不改写原文。
        </p>
        <Textarea
          className="mt-2 min-h-28 text-xs leading-5"
          value={state.manualCopy}
          disabled={busy}
          onChange={(event) => state.setManualCopy(event.target.value)}
          placeholder="把正文粘贴到这里…"
          aria-label="手动文案"
        />
        <Button
          className="mt-2"
          size="sm"
          variant="primary"
          disabled={busy || !state.manualCopy.trim()}
          onClick={state.applyManualCopy}
        >
          使用手动文案
        </Button>
      </details>
    </div>
  )
}
