/** 第 5 步：基于拆解结果做改款方案与变体重绘，至少一项明确改动 */
import { useState } from 'react'
import { ArrowLeft, Download, Loader2, Sparkles, Trash2, Wand2 } from 'lucide-react'
import { garmentStore, useGarmentStore, useGarmentStoreSelector } from '../../store/garmentStore'
import { store, useStore } from '../../store/store'
import { AsyncImage } from '../viewer'
import { Badge, Button, ProgressBar } from '../ui'
import { taskStateOf } from '../../lib/garment/task-state'
import { GARMENT_VARIANT_PRESET_LABELS } from '../../lib/garment/spec'
import { VARIANT_PRESET_HINTS } from '../../lib/garment/variant'
import { downloadBlobAs } from '../../lib/image-utils'
import type { GarmentVariant, GarmentVariantPreset } from '../../lib/garment/types'

const PRESETS = Object.keys(GARMENT_VARIANT_PRESET_LABELS) as GarmentVariantPreset[]

function VariantCard({ variant }: { variant: GarmentVariant }) {
  const main = useStore()
  const task = variant.taskId ? main.tasks[variant.taskId] : undefined
  const state = taskStateOf(task, variant.status, main.images)
  const thumb = state.images.find((image) => image.thumbBlob)?.thumbBlob

  const download = async () => {
    const imageId = task?.imageIds[0]
    if (!imageId) return
    const image = await store.getFullImage(imageId)
    if (image?.blob) downloadBlobAs(image.blob, `${variant.name}.${image.mime?.split('/')[1] ?? 'png'}`)
  }

  return (
    <article className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-line bg-panel">
      <div className="flex items-start justify-between gap-2 border-b border-line p-2.5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="truncate text-[13px] font-medium text-ink">{variant.name}</span>
            <Badge tone="accent">{GARMENT_VARIANT_PRESET_LABELS[variant.preset]}</Badge>
            <Badge tone={state.tone}>{state.text}</Badge>
          </div>
          <div className="mt-1 flex flex-wrap gap-1">
            {variant.changes.map((change, index) => (
              <span key={index} className="rounded bg-subtle px-1.5 py-0.5 text-[10px] text-ink-2">
                {change.field}：{change.from || '原状态'} → {change.to}
              </span>
            ))}
          </div>
        </div>
        <button
          type="button"
          title="删除方案"
          onClick={() => garmentStore.removeVariant(variant.id)}
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-ink-3 hover:bg-danger-soft hover:text-danger cursor-pointer"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="flex flex-1 flex-col gap-2 p-2.5">
        {thumb ? (
          <button
            type="button"
            onClick={() => store.openLightbox(task?.imageIds ?? [], 0)}
            className="cursor-zoom-in overflow-hidden rounded-lg border border-line"
          >
            <AsyncImage blob={thumb} alt={variant.name} className="h-44 w-full object-contain" />
          </button>
        ) : (
          <div className="flex h-44 items-center justify-center rounded-lg border border-dashed border-line text-ink-3">
            {state.status === 'generating' ? (
              <Loader2 className="h-5 w-5 animate-spin" />
            ) : state.status === 'failed' ? (
              <span className="px-3 text-center text-[11px] text-danger">{variant.error || '生成失败'}</span>
            ) : (
              <Sparkles className="h-5 w-5 opacity-40" />
            )}
          </div>
        )}
        {state.status === 'generating' && <ProgressBar value={state.progress} />}

        <details>
          <summary className="cursor-pointer text-[10px] text-ink-3">查看生图 Prompt</summary>
          <textarea
            defaultValue={variant.prompt}
            rows={5}
            onBlur={(event) => garmentStore.updateVariant(variant.id, { prompt: event.target.value })}
            className="mt-1.5 w-full resize-y p-2 text-[11px] leading-relaxed"
          />
        </details>

        <div className="mt-auto flex items-center justify-between gap-2">
          <span className="text-[10px] text-ink-3">{variant.taskId ? `任务 ${variant.taskId.slice(-6)}` : '未生成'}</span>
          <div className="flex gap-1">
            <Button variant="ghost" size="xs" disabled={state.images.length === 0} onClick={() => void download()}>
              <Download className="h-3 w-3" /> 下载
            </Button>
            <Button
              variant="default"
              size="xs"
              disabled={state.status === 'generating' || variant.changes.length === 0}
              onClick={() => void garmentStore.renderVariant(variant.id)}
            >
              {state.status === 'generating' ? <Loader2 className="h-3 w-3 animate-spin" /> : <Wand2 className="h-3 w-3" />}
              {state.status === 'done' ? '重新生成' : '生成'}
            </Button>
          </div>
        </div>
      </div>
    </article>
  )
}

export function VariantStep() {
  const project = useGarmentStoreSelector((state) =>
    state.activeProjectId ? state.projects[state.activeProjectId] : undefined,
  )
  const { planningVariant, error } = useGarmentStore()
  const [preset, setPreset] = useState<GarmentVariantPreset>('color')
  const [requirement, setRequirement] = useState('')

  if (!project?.spec) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 text-ink-3">
        <p className="text-sm">还没有拆解结果</p>
        <Button variant="primary" onClick={() => garmentStore.setStep(1)}>
          先完成拆解
        </Button>
      </div>
    )
  }

  return (
    <div className="mx-auto flex w-full max-w-[1400px] flex-col gap-3 p-4">
      <section className="rounded-xl border border-line bg-panel p-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold text-ink">仿制改款</span>
          <Badge tone="warn">至少一项明确改动</Badge>
        </div>
        <p className="mt-1 text-[11px] leading-relaxed text-ink-3">
          方案会写清改动前后，生成时自动排除品牌标识、图内文字和原图构图。这是改款重绘，不是 1:1 复刻。
        </p>

        <div className="mt-3 flex flex-wrap gap-1.5">
          {PRESETS.map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => setPreset(value)}
              className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-colors cursor-pointer ${
                preset === value ? 'border-accent bg-accent-soft text-accent' : 'border-line text-ink-2 hover:border-accent'
              }`}
            >
              {GARMENT_VARIANT_PRESET_LABELS[value]}
            </button>
          ))}
        </div>
        <textarea
          value={requirement}
          onChange={(event) => setRequirement(event.target.value)}
          rows={2}
          placeholder={VARIANT_PRESET_HINTS[preset]}
          className="mt-2 w-full resize-y p-2.5 text-[12px]"
        />
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <Button
            variant="primary"
            size="sm"
            disabled={planningVariant}
            onClick={() => void garmentStore.planVariant(preset, requirement)}
          >
            {planningVariant ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
            {planningVariant ? '生成方案中…' : '生成改款方案'}
          </Button>
          {planningVariant && (
            <Button variant="ghost" size="sm" onClick={() => garmentStore.cancelVariant()}>
              取消
            </Button>
          )}
          <span className="text-[11px] text-ink-3">先出改动方案，再生成图。推理模型通常 1–5 分钟</span>
        </div>
      </section>

      {error && (
        <div className="rounded-lg bg-danger-soft px-3 py-2 text-[12px] leading-relaxed text-danger">{error}</div>
      )}

      {project.variants.length === 0 ? (
        <div className="flex h-48 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-line bg-panel/40 text-ink-3">
          <Sparkles className="h-6 w-6 opacity-40" />
          <p className="text-[12px]">还没有改款方案</p>
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {project.variants.map((variant) => (
            <VariantCard key={variant.id} variant={variant} />
          ))}
        </div>
      )}

      <div className="flex items-center justify-between gap-2 pb-6">
        <Button variant="ghost" onClick={() => garmentStore.setStep(4)}>
          <ArrowLeft className="h-4 w-4" /> 回到拆解图
        </Button>
        <span className="text-[11px] text-ink-3">改款图会进入历史，可在主工作区继续放大与下载</span>
      </div>
    </div>
  )
}
