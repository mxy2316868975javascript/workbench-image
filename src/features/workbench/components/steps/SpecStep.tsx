import { ImageIcon } from 'lucide-react'
import { useId } from 'react'
import { Badge, EmptyState, Field, Input, Select, Textarea } from '@/components/ui'
import type { PanelRole, PanelSpec } from '@/lib/content/types'
import { PANEL_IMAGE_STATUS_META } from '../PageSequence'

const PANEL_ROLE_OPTIONS: Array<{ value: PanelRole; label: string }> = [
  { value: 'hook', label: '钩子' },
  { value: 'body', label: '展开' },
  { value: 'turn', label: '反转' },
  { value: 'ending', label: '收尾' },
]

export interface SpecStepProps {
  panel: PanelSpec | null
  panelLabel?: string
  onChange: (patch: Partial<PanelSpec>) => void
  disabled?: boolean
}

function splitList(value: string): string[] {
  return value
    .split(/[,，]/)
    .map((item) => item.trim())
    .filter(Boolean)
}

export function SpecStep({ panel, panelLabel = '当前画面', onChange, disabled = false }: SpecStepProps) {
  const prefix = useId()

  if (!panel) {
    return (
      <EmptyState
        icon={<ImageIcon className="h-5 w-5" />}
        title="先选择一页"
        description="在左侧页面序列或中间画布选择页面和画面，再编辑场景、动作和构图。"
      />
    )
  }

  const statusMeta = PANEL_IMAGE_STATUS_META[panel.status]

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Badge>{panelLabel}</Badge>
        <Badge tone={statusMeta.tone}>{statusMeta.label}</Badge>
        <span className="text-[11px] text-ink-3">修改画面脚本后，相关图片会标记为需重生成。</span>
      </div>

      <fieldset disabled={disabled} className="flex flex-col gap-3 rounded-xl border border-line bg-subtle/20 p-3">
        <legend className="px-1 text-[11px] font-medium text-ink-2">画面</legend>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="叙事角色" htmlFor={`${prefix}-role`}>
            <Select
              id={`${prefix}-role`}
              value={panel.role}
              onChange={(event) => onChange({ role: event.target.value as PanelRole })}
            >
              {PANEL_ROLE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="出图尺寸" htmlFor={`${prefix}-size`} hint="沿用模型支持的宽×高写法。">
            <Input
              id={`${prefix}-size`}
              value={panel.size}
              placeholder="1024x1536"
              onChange={(event) => onChange({ size: event.target.value })}
            />
          </Field>
        </div>

        <Field label="场景" htmlFor={`${prefix}-scene`}>
          <Textarea
            id={`${prefix}-scene`}
            className="min-h-20"
            value={panel.scene}
            placeholder="时间、地点、天气和画面里正在发生什么"
            onChange={(event) => onChange({ scene: event.target.value })}
          />
        </Field>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="动作" htmlFor={`${prefix}-action`}>
            <Textarea
              id={`${prefix}-action`}
              className="min-h-16"
              value={panel.action}
              placeholder="角色在做什么"
              onChange={(event) => onChange({ action: event.target.value })}
            />
          </Field>
          <Field label="表情" htmlFor={`${prefix}-expression`}>
            <Textarea
              id={`${prefix}-expression`}
              className="min-h-16"
              value={panel.expression}
              placeholder="情绪和视线方向"
              onChange={(event) => onChange({ expression: event.target.value })}
            />
          </Field>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="角色 ID" htmlFor={`${prefix}-characters`} hint="多个用逗号分隔；留空表示不引用角色卡。">
            <Input
              id={`${prefix}-characters`}
              value={panel.characterIds.join(', ')}
              placeholder="character-id"
              onChange={(event) => onChange({ characterIds: splitList(event.target.value) })}
            />
          </Field>
          <Field label="道具" htmlFor={`${prefix}-props`} hint="多个用逗号分隔。">
            <Input
              id={`${prefix}-props`}
              value={panel.props.join(', ')}
              placeholder="折叠伞, 通勤包"
              onChange={(event) => onChange({ props: splitList(event.target.value) })}
            />
          </Field>
        </div>
      </fieldset>

      <fieldset disabled={disabled} className="flex flex-col gap-3 rounded-xl border border-line bg-subtle/20 p-3">
        <legend className="px-1 text-[11px] font-medium text-ink-2">构图与文字</legend>

        <Field label="背景" htmlFor={`${prefix}-background`}>
          <Input
            id={`${prefix}-background`}
            value={panel.background}
            placeholder="背景元素、光源和色调"
            onChange={(event) => onChange({ background: event.target.value })}
          />
        </Field>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="构图" htmlFor={`${prefix}-composition`}>
            <Textarea
              id={`${prefix}-composition`}
              className="min-h-16"
              value={panel.composition}
              placeholder="景别、机位和留白"
              onChange={(event) => onChange({ composition: event.target.value })}
            />
          </Field>
          <Field label="文字区" htmlFor={`${prefix}-text-zone`}>
            <Textarea
              id={`${prefix}-text-zone`}
              className="min-h-16"
              value={panel.textZone}
              placeholder="文字放哪里，占多大"
              onChange={(event) => onChange({ textZone: event.target.value })}
            />
          </Field>
        </div>

        <Field label="负向提示词" htmlFor={`${prefix}-negative`}>
          <Textarea
            id={`${prefix}-negative`}
            className="min-h-16"
            value={panel.negativePrompt}
            placeholder="多人、文字水印、畸形手指"
            onChange={(event) => onChange({ negativePrompt: event.target.value })}
          />
        </Field>
      </fieldset>

      <fieldset disabled={disabled} className="flex flex-col gap-3 rounded-xl border border-line bg-subtle/20 p-3">
        <legend className="px-1 text-[11px] font-medium text-ink-2">生成参数</legend>

        <Field label="提示词覆盖" htmlFor={`${prefix}-prompt`} hint="填写后整段覆盖自动拼接的提示词，适合精确复现。">
          <Textarea
            id={`${prefix}-prompt`}
            className="min-h-20"
            value={panel.promptOverride}
            placeholder="可选"
            onChange={(event) => onChange({ promptOverride: event.target.value })}
          />
        </Field>

        <Field label="随机种子" htmlFor={`${prefix}-seed`} hint="留空表示每次随机。">
          <Input
            id={`${prefix}-seed`}
            type="number"
            value={panel.seed ?? ''}
            placeholder="可选"
            onChange={(event) => {
              if (event.target.value === '') {
                onChange({ seed: null })
                return
              }
              const seed = Number(event.target.value)
              onChange({ seed: Number.isFinite(seed) ? seed : null })
            }}
          />
        </Field>
      </fieldset>
    </div>
  )
}
