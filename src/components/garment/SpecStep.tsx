/** 第 2 步：校对拆解卡，编辑结构、面料、配色与部件证据等级 */
import { useState, type ReactNode } from 'react'
import { ArrowLeft, ArrowRight, Plus, RotateCcw, Trash2 } from 'lucide-react'
import { garmentStore, useGarmentStoreSelector } from '../../store/garmentStore'
import { store } from '../../store/store'
import { Badge, Button, Select } from '../ui'
import { ListField, TextField } from './common'
import {
  countGarmentParts,
  GARMENT_CATEGORY_LABELS,
  GARMENT_EVIDENCE_LABELS,
  GARMENT_PARTS,
} from '../../lib/garment/spec'
import type { GarmentCategory, GarmentColor, GarmentEvidence } from '../../lib/garment/types'

const CATEGORY_OPTIONS = (Object.keys(GARMENT_CATEGORY_LABELS) as GarmentCategory[]).map((value) => ({
  value,
  label: GARMENT_CATEGORY_LABELS[value],
}))

const EVIDENCE_OPTIONS = (Object.keys(GARMENT_EVIDENCE_LABELS) as GarmentEvidence[]).map((value) => ({
  value,
  label: GARMENT_EVIDENCE_LABELS[value],
}))

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="rounded-xl border border-line bg-panel p-3">
      <div className="mb-2.5 flex items-baseline justify-between gap-2">
        <h3 className="text-xs font-semibold text-ink">{title}</h3>
        {hint && <span className="text-[10px] text-ink-3">{hint}</span>}
      </div>
      <div className="grid gap-2.5 sm:grid-cols-2">{children}</div>
    </section>
  )
}

export function SpecStep() {
  const project = useGarmentStoreSelector((state) =>
    state.activeProjectId ? state.projects[state.activeProjectId] : undefined,
  )
  const [customName, setCustomName] = useState('')

  if (!project?.spec) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 text-ink-3">
        <p className="text-sm">还没有拆解结果</p>
        <Button variant="primary" onClick={() => garmentStore.setStep(1)}>
          去上传与拆解
        </Button>
      </div>
    )
  }

  const spec = project.spec
  const stats = countGarmentParts(project.parts)
  const missingPresets = GARMENT_PARTS[spec.category].filter(
    (preset) => !project.parts.some((part) => part.name === preset.name),
  )

  const updateColors = (colors: GarmentColor[]) => garmentStore.updateSpec({ colors })
  const patchColor = (index: number, patch: Partial<GarmentColor>) => {
    updateColors(spec.colors.map((color, i) => (i === index ? { ...color, ...patch } : color)))
  }

  return (
    <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-3 p-4">
      <section className="rounded-xl border border-line bg-panel p-3">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="accent">{GARMENT_CATEGORY_LABELS[spec.category]}</Badge>
          <span className="text-[11px] text-ink-3">
            {stats.total} 个部件 · 可见 {stats.visible} · 假设 {stats.assumed}
          </span>
          {spec.brandMarks.length > 0 && <Badge tone="warn">含品牌标识，生成时排除</Badge>}
          {spec.unknowns.length > 0 && <Badge tone="muted">{spec.unknowns.length} 项待确认</Badge>}
        </div>
        <p className="mt-2 text-[12px] leading-relaxed text-ink-2">{spec.summary || '（没有摘要）'}</p>
        {spec.categoryNote && <p className="mt-1 text-[11px] text-ink-3">品类依据：{spec.categoryNote}</p>}
      </section>

      <Section title="版型与结构" hint="空值表示图片无法确认">
        <label className="flex flex-col gap-1.5">
          <span className="text-xs font-medium text-ink-2">品类</span>
          <Select
            value={spec.category}
            options={CATEGORY_OPTIONS}
            onChange={(value) => garmentStore.updateSpec({ category: value as GarmentCategory })}
          />
        </label>
        <TextField label="品类依据" value={spec.categoryNote} onChange={(value) => garmentStore.updateSpec({ categoryNote: value })} />
        <TextField label="廓形" value={spec.silhouette} onChange={(value) => garmentStore.updateSpec({ silhouette: value })} />
        <TextField label="松量" value={spec.fit} onChange={(value) => garmentStore.updateSpec({ fit: value })} />
        <TextField label="衣长" value={spec.length} onChange={(value) => garmentStore.updateSpec({ length: value })} />
        <TextField label="领型" value={spec.collar} onChange={(value) => garmentStore.updateSpec({ collar: value })} />
        <TextField label="袖型 / 袖长" value={spec.sleeves} onChange={(value) => garmentStore.updateSpec({ sleeves: value })} />
        <TextField label="袖口" value={spec.cuffs} onChange={(value) => garmentStore.updateSpec({ cuffs: value })} />
        <TextField label="门襟 / 开合" value={spec.placket} onChange={(value) => garmentStore.updateSpec({ placket: value })} />
        <TextField label="口袋" value={spec.pockets} onChange={(value) => garmentStore.updateSpec({ pockets: value })} />
        <TextField label="下摆" value={spec.hem} onChange={(value) => garmentStore.updateSpec({ hem: value })} />
        <ListField
          label="分割线"
          hint="每行一条"
          value={spec.seams}
          onChange={(value) => garmentStore.updateSpec({ seams: value })}
        />
      </Section>

      <Section title="面料与工艺" hint="只给候选，不给成分比例">
        <ListField label="面料候选" value={spec.fabrics} onChange={(value) => garmentStore.updateSpec({ fabrics: value })} />
        <ListField label="可见工艺" value={spec.crafts} onChange={(value) => garmentStore.updateSpec({ crafts: value })} />
        <TextField label="厚薄" value={spec.weight} onChange={(value) => garmentStore.updateSpec({ weight: value })} />
        <TextField label="弹性" value={spec.stretch} onChange={(value) => garmentStore.updateSpec({ stretch: value })} />
        <TextField label="光泽" value={spec.sheen} onChange={(value) => garmentStore.updateSpec({ sheen: value })} />
        <TextField label="里布" value={spec.lining} onChange={(value) => garmentStore.updateSpec({ lining: value })} />
        <ListField label="辅料" value={spec.trims} onChange={(value) => garmentStore.updateSpec({ trims: value })} />
        <TextField label="图案" value={spec.pattern} onChange={(value) => garmentStore.updateSpec({ pattern: value })} />
      </Section>

      <section className="rounded-xl border border-line bg-panel p-3">
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <h3 className="text-xs font-semibold text-ink">配色</h3>
          <Button
            size="xs"
            variant="ghost"
            onClick={() => updateColors([...spec.colors, { name: '', hex: '#cccccc', area: '' }])}
          >
            <Plus className="h-3 w-3" /> 添加
          </Button>
        </div>
        {spec.colors.length === 0 && <p className="text-[11px] text-ink-3">还没有配色，添加后拆解图会显示色卡。</p>}
        <div className="flex flex-col gap-2">
          {spec.colors.map((color, index) => (
            <div key={index} className="grid grid-cols-[1fr_92px_1fr_auto] items-center gap-2">
              <input
                value={color.name}
                placeholder="颜色名"
                onChange={(event) => patchColor(index, { name: event.target.value })}
                className="p-2 text-[12px]"
              />
              <input
                value={color.hex}
                placeholder="#rrggbb"
                onChange={(event) => patchColor(index, { hex: event.target.value })}
                className="p-2 text-[12px]"
              />
              <input
                value={color.area}
                placeholder="覆盖面积"
                onChange={(event) => patchColor(index, { area: event.target.value })}
                className="p-2 text-[12px]"
              />
              <button
                type="button"
                title="删除配色"
                onClick={() => updateColors(spec.colors.filter((_, i) => i !== index))}
                className="flex h-8 w-8 items-center justify-center rounded-md text-ink-3 hover:bg-danger-soft hover:text-danger cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      </section>

      <Section title="风险与待确认" hint="不会进入生图 Prompt">
        <ListField
          label="品牌标识"
          hint="只记位置与类型"
          value={spec.brandMarks}
          onChange={(value) => garmentStore.updateSpec({ brandMarks: value })}
        />
        <ListField
          label="待确认"
          value={spec.unknowns}
          onChange={(value) => garmentStore.updateSpec({ unknowns: value })}
        />
        <TextField label="一句话总结" value={spec.summary} onChange={(value) => garmentStore.updateSpec({ summary: value })} />
      </Section>

      <section className="rounded-xl border border-line bg-panel p-3">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-semibold text-ink">部件表</h3>
          <Button
            size="xs"
            variant="ghost"
            onClick={() =>
              store.requestConfirm({
                title: '重建全部部件 Prompt',
                message: '会按当前 spec 重算所有部件 Prompt，手改内容会被覆盖。',
                confirmText: '重建',
                run: () => garmentStore.rebuildPrompts(),
              })
            }
          >
            <RotateCcw className="h-3 w-3" /> 重建 Prompt
          </Button>
        </div>
        <div className="flex flex-col gap-1.5">
          {project.parts.map((part) => (
            <div key={part.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-line bg-subtle/20 px-2 py-1.5">
              <input
                defaultValue={part.name}
                onBlur={(event) => {
                  const name = event.target.value.trim()
                  if (name && name !== part.name) garmentStore.updatePart(part.id, { name })
                }}
                className="w-24 p-1.5 text-[12px]"
              />
              <div className="w-24">
                <Select
                  size="sm"
                  value={part.evidence}
                  options={EVIDENCE_OPTIONS}
                  onChange={(value) => garmentStore.updatePart(part.id, { evidence: value as GarmentEvidence })}
                />
              </div>
              <input
                defaultValue={part.role}
                placeholder="结构作用"
                onBlur={(event) => garmentStore.updatePart(part.id, { role: event.target.value.trim() })}
                className="min-w-[120px] flex-1 p-1.5 text-[12px]"
              />
              <label className="flex items-center gap-1 text-[11px] text-ink-3">
                <input
                  type="checkbox"
                  checked={part.enabled}
                  onChange={() => garmentStore.togglePart(part.id)}
                />
                参与
              </label>
              <button
                type="button"
                title="删除部件"
                onClick={() => garmentStore.removePart(part.id)}
                className="flex h-7 w-7 items-center justify-center rounded-md text-ink-3 hover:bg-danger-soft hover:text-danger cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
        {missingPresets.length > 0 && (
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] text-ink-3">补回预设：</span>
            {missingPresets.map((preset) => (
              <Button key={preset.name} size="xs" variant="ghost" onClick={() => garmentStore.addPart(preset.name)}>
                <Plus className="h-3 w-3" /> {preset.name}
              </Button>
            ))}
          </div>
        )}
        <div className="mt-2 flex items-center gap-2">
          <input
            value={customName}
            placeholder="自定义部件名"
            onChange={(event) => setCustomName(event.target.value)}
            className="max-w-[200px] p-2 text-[12px]"
          />
          <Button
            size="sm"
            variant="ghost"
            disabled={!customName.trim()}
            onClick={() => {
              garmentStore.addPart(customName)
              setCustomName('')
            }}
          >
            <Plus className="h-3.5 w-3.5" /> 添加
          </Button>
        </div>
      </section>

      <div className="flex items-center justify-between gap-2 pb-6">
        <Button variant="ghost" onClick={() => garmentStore.setStep(1)}>
          <ArrowLeft className="h-4 w-4" /> 回到上传
        </Button>
        <Button variant="primary" onClick={() => garmentStore.setStep(3)}>
          下一步：部件图 <ArrowRight className="h-4 w-4" />
        </Button>
      </div>
    </div>
  )
}
