import { Play, Square, TriangleAlert } from 'lucide-react'
import { Badge, Button, Field, Select, Textarea } from '@/components/ui'
import { CONTENT_TYPE_LABELS, DELIVERY_LABELS, type NoteDeliveryMode } from '@/lib/noteContent'
import { canGenerateStoryboard, getContentPages, useLabFlowStore } from '../useLabFlowStore'

export function StoryboardInspector() {
  const state = useLabFlowStore()
  const content = state.content
  const pages = getContentPages(state)
  const unitCount = pages.reduce((sum, page) => sum + page.units.length, 0)
  const busy = Boolean(state.running)
  const canGenerate = canGenerateStoryboard(state)
  const storyboard = state.storyboard

  if (!content) {
    return (
      <p className="rounded-xl border border-dashed border-line p-4 text-center text-[11px] leading-5 text-ink-3">
        内容整理完成后，在这里选择交付方式并生成分镜。生成画面描述需要文本模型。
      </p>
    )
  }

  return (
    <div className="space-y-3">
      <div className="rounded-xl border border-line bg-subtle/40 p-3">
        <p className="text-xs font-semibold text-ink">
          {CONTENT_TYPE_LABELS[content.structure.contentType]} · {pages.length} 页 · {pages.length * 2} 格
        </p>
        <p className="mt-0.5 text-[10px] leading-4 text-ink-3">
          生成后会创建项目并写入本机，停在本页；点「打开生图工作台」再进画布。
        </p>
      </div>

      <Field label="交付方式" hint="决定文案如何拆页，改动会立刻反映到页数">
        <Select
          className="h-9 text-xs"
          value={state.delivery}
          disabled={busy}
          onChange={(event) => state.setDelivery(event.target.value as NoteDeliveryMode)}
        >
          {(Object.keys(DELIVERY_LABELS) as NoteDeliveryMode[]).map((mode) => (
            <option key={mode} value={mode}>
              {DELIVERY_LABELS[mode]}
            </option>
          ))}
        </Select>
      </Field>

      <details className="rounded-xl border border-line bg-panel p-3">
        <summary className="cursor-pointer text-xs font-medium text-ink-2">高级设置</summary>
        <div className="mt-2 space-y-2">
          <Field label="画风覆盖" hint="留空使用角色卡画风或解析画风">
            <Textarea
              className="min-h-16 text-xs"
              value={state.styleOverride}
              disabled={busy}
              onChange={(event) => state.setStyleOverride(event.target.value)}
            />
          </Field>
          <Field label="负向词覆盖" hint="留空使用默认负向词">
            <Textarea
              className="min-h-16 text-xs"
              value={state.negativeOverride}
              disabled={busy}
              onChange={(event) => state.setNegativeOverride(event.target.value)}
            />
          </Field>
        </div>
      </details>

      {!content.quality.usable ? (
        <p className="flex items-start gap-1.5 text-[11px] leading-4 text-warn">
          <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          正文不足，先回「内容整理」勾选或补全片段。
        </p>
      ) : null}

      {storyboard ? (
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[10px] font-medium text-ink-3">已生成的分镜</p>
            <Badge tone="success">
              {storyboard.pages} 页 · {storyboard.panels} 格
            </Badge>
          </div>
          <div className="max-h-56 space-y-2 overflow-y-auto pr-1">
            {storyboard.plan.pages.map((page) => (
              <div key={page.id} className="rounded-xl border border-line bg-subtle/40 p-2.5">
                <p className="text-[11px] font-semibold text-ink">{page.title}</p>
                <p className="mt-0.5 text-[10px] leading-4 text-ink-3">{page.goal}</p>
                <ul className="mt-1 space-y-1">
                  {page.panels.map((panel, index) => (
                    // biome-ignore lint/suspicious/noArrayIndexKey: 每页固定两格，顺序和数量不会变化。
                    <li key={`${page.id}-${index}`} className="text-[10px] leading-4 text-ink-2">
                      <span className="font-mono text-ink-3">{index + 1}.</span> {panel.scene || panel.sourceText}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <Button
          variant="primary"
          loading={state.running === 'generate'}
          disabled={busy || !canGenerate}
          onClick={() => void state.generate()}
          leftIcon={<Play className="h-3.5 w-3.5" />}
        >
          {storyboard ? '重新生成（会新建项目）' : '生成分镜并保存'}
        </Button>
        {state.running === 'generate' ? (
          <Button size="sm" onClick={state.stop} leftIcon={<Square className="h-3.5 w-3.5" />}>
            停止
          </Button>
        ) : null}
      </div>

      {!canGenerate && !state.running ? (
        <p className="text-[10px] leading-4 text-ink-3">
          {unitCount < 2
            ? '至少选择两段文案，保证每页两格都有内容。'
            : '需要文本模型、可用文案和至少一页内容才能生成。'}
        </p>
      ) : null}
    </div>
  )
}
