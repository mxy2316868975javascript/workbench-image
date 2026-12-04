import { Type } from 'lucide-react'
import { Badge, type BadgeTone, EmptyState, Field, Input, Select, Textarea } from '@/components/ui'
import { cn } from '@/lib/cn'
import type { PanelSpec, TextBlock, TextRole } from '@/lib/content/types'

const TEXT_ROLE_META: Record<TextRole, { label: string; tone: BadgeTone }> = {
  title: { label: '标题', tone: 'accent' },
  body: { label: '正文', tone: 'muted' },
  emphasis: { label: '强调', tone: 'warn' },
  caption: { label: '注释', tone: 'muted' },
  tag: { label: '标签', tone: 'success' },
}

const ALIGN_OPTIONS: Array<{ value: TextBlock['align']; label: string }> = [
  { value: 'left', label: '左对齐' },
  { value: 'center', label: '居中' },
  { value: 'right', label: '右对齐' },
]

export interface TextStepProps {
  blocks: TextBlock[]
  panels: PanelSpec[]
  selectedPanelId: string | null
  onChange: (blockId: string, patch: Partial<TextBlock>) => void
  disabled?: boolean
}

function numeric(value: string, fallback: number): number {
  const parsed = Number.parseFloat(value)
  return Number.isFinite(parsed) ? parsed : fallback
}

export function TextStep({ blocks, panels, selectedPanelId, onChange, disabled = false }: TextStepProps) {
  if (blocks.length === 0) {
    return (
      <EmptyState
        icon={<Type className="h-5 w-5" />}
        title="这一页还没有文字"
        description="文字块决定标题、正文和强调落在画布的什么位置。可以先在画布占位里确认版面，再回来补文字。"
      />
    )
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="text-[11px] leading-5 text-ink-3">
        修改文字后预览会实时更新；导出前还会重新检查溢出。共 {blocks.length} 段。
      </p>

      {blocks.map((block, index) => {
        const meta = TEXT_ROLE_META[block.role]
        const panelIndex = panels.findIndex((panel) => panel.id === block.panelId)
        const active = block.panelId !== null && block.panelId === selectedPanelId

        return (
          <fieldset
            key={block.id}
            disabled={disabled}
            className={cn(
              'flex flex-col gap-3 rounded-xl border bg-subtle/20 p-3',
              active ? 'border-accent/45' : 'border-line',
            )}
          >
            <legend className="px-1">
              <span className="inline-flex items-center gap-1.5">
                <Badge>{index + 1}</Badge>
                <Badge tone={meta.tone}>{meta.label}</Badge>
                <span className="text-[10px] text-ink-3">{panelIndex >= 0 ? `格 ${panelIndex + 1}` : '整页'}</span>
              </span>
            </legend>

            <Field label="文字内容" htmlFor={`text-content-${block.id}`}>
              <Textarea
                id={`text-content-${block.id}`}
                className="min-h-20"
                value={block.content}
                placeholder="这一块要显示的文字"
                onChange={(event) => onChange(block.id, { content: event.target.value })}
              />
            </Field>

            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="角色" htmlFor={`text-role-${block.id}`}>
                <Select
                  id={`text-role-${block.id}`}
                  value={block.role}
                  onChange={(event) => onChange(block.id, { role: event.target.value as TextRole })}
                >
                  {(Object.keys(TEXT_ROLE_META) as TextRole[]).map((role) => (
                    <option key={role} value={role}>
                      {TEXT_ROLE_META[role].label}
                    </option>
                  ))}
                </Select>
              </Field>

              <Field label="所属画面" htmlFor={`text-panel-${block.id}`}>
                <Select
                  id={`text-panel-${block.id}`}
                  value={block.panelId ?? ''}
                  onChange={(event) => onChange(block.id, { panelId: event.target.value || null })}
                >
                  <option value="">整页</option>
                  {panels.map((panel, index) => (
                    <option key={panel.id} value={panel.id}>
                      格 {index + 1}
                    </option>
                  ))}
                </Select>
              </Field>

              <Field label="对齐" htmlFor={`text-align-${block.id}`}>
                <Select
                  id={`text-align-${block.id}`}
                  value={block.align}
                  onChange={(event) => onChange(block.id, { align: event.target.value as TextBlock['align'] })}
                >
                  {ALIGN_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Field label="字号" htmlFor={`text-font-size-${block.id}`}>
                <Input
                  id={`text-font-size-${block.id}`}
                  type="number"
                  value={block.fontSize}
                  onChange={(event) => onChange(block.id, { fontSize: numeric(event.target.value, block.fontSize) })}
                />
              </Field>
              <Field label="行高" htmlFor={`text-line-height-${block.id}`}>
                <Input
                  id={`text-line-height-${block.id}`}
                  type="number"
                  step="0.05"
                  value={block.lineHeight}
                  onChange={(event) =>
                    onChange(block.id, { lineHeight: numeric(event.target.value, block.lineHeight) })
                  }
                />
              </Field>
              <Field label="最大行数" htmlFor={`text-max-lines-${block.id}`}>
                <Input
                  id={`text-max-lines-${block.id}`}
                  type="number"
                  value={block.maxLines}
                  onChange={(event) => onChange(block.id, { maxLines: numeric(event.target.value, block.maxLines) })}
                />
              </Field>
              <Field label="字体 token" htmlFor={`text-font-token-${block.id}`}>
                <Input
                  id={`text-font-token-${block.id}`}
                  value={block.fontToken}
                  placeholder="titleFont"
                  onChange={(event) => onChange(block.id, { fontToken: event.target.value })}
                />
              </Field>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              <Field label="X" htmlFor={`text-x-${block.id}`}>
                <Input
                  id={`text-x-${block.id}`}
                  type="number"
                  value={block.x}
                  onChange={(event) => onChange(block.id, { x: numeric(event.target.value, block.x) })}
                />
              </Field>
              <Field label="Y" htmlFor={`text-y-${block.id}`}>
                <Input
                  id={`text-y-${block.id}`}
                  type="number"
                  value={block.y}
                  onChange={(event) => onChange(block.id, { y: numeric(event.target.value, block.y) })}
                />
              </Field>
              <Field label="宽" htmlFor={`text-width-${block.id}`}>
                <Input
                  id={`text-width-${block.id}`}
                  type="number"
                  value={block.width}
                  onChange={(event) => onChange(block.id, { width: numeric(event.target.value, block.width) })}
                />
              </Field>
              <Field label="高" htmlFor={`text-height-${block.id}`}>
                <Input
                  id={`text-height-${block.id}`}
                  type="number"
                  value={block.height}
                  onChange={(event) => onChange(block.id, { height: numeric(event.target.value, block.height) })}
                />
              </Field>
              <Field label="颜色 token" htmlFor={`text-color-token-${block.id}`}>
                <Input
                  id={`text-color-token-${block.id}`}
                  value={block.colorToken}
                  placeholder="titleColor"
                  onChange={(event) => onChange(block.id, { colorToken: event.target.value })}
                />
              </Field>
            </div>
          </fieldset>
        )
      })}
    </div>
  )
}
