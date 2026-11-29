/** 第 3 步：逐部件出图，单张可重试，参考图固定取正面、背面与细节 */
import { ArrowLeft, ArrowRight, Download, ImageIcon, Loader2, RefreshCw, Wand2 } from 'lucide-react'
import { garmentStore, useGarmentStore, useGarmentStoreSelector } from '../../store/garmentStore'
import { store, useStore } from '../../store/store'
import { AsyncImage } from '../viewer'
import { Badge, Button, ProgressBar, Select } from '../ui'
import { EvidenceBadge } from './common'
import { taskStateOf } from '../../lib/garment/task-state'
import { countGarmentParts } from '../../lib/garment/spec'
import { pickPartRefs } from '../../lib/garment/parts'
import { downloadBlobAs } from '../../lib/image-utils'
import type { GarmentPart } from '../../lib/garment/types'

const SIZE_OPTIONS = [
  { value: '1024x1024', label: '1024 方图' },
  { value: '1024x1536', label: '1024 竖图' },
  { value: '1536x1024', label: '1536 横图' },
]

const QUALITY_OPTIONS = [
  { value: 'low', label: '低' },
  { value: 'medium', label: '中' },
  { value: 'high', label: '高' },
  { value: 'auto', label: '自动' },
]

function PartCard({ part }: { part: GarmentPart }) {
  const main = useStore()
  const task = part.taskId ? main.tasks[part.taskId] : undefined
  const state = taskStateOf(task, part.status, main.images)
  const thumb = state.images.find((image) => image.thumbBlob)?.thumbBlob
  const canGenerate = part.enabled && state.status !== 'generating'

  const preview = () => {
    if (!task?.imageIds.length) return
    store.openLightbox(task.imageIds, 0)
  }

  const download = async () => {
    const imageId = task?.imageIds[0]
    if (!imageId) return
    const image = await store.getFullImage(imageId)
    if (image?.blob) {
      downloadBlobAs(image.blob, `${part.name}.${image.mime?.split('/')[1] ?? 'png'}`)
    }
  }

  return (
    <article className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-line bg-panel">
      <div className="flex items-start justify-between gap-2 border-b border-line p-2.5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="truncate text-[13px] font-medium text-ink">{part.name}</span>
            <EvidenceBadge evidence={part.evidence} />
            <Badge tone={state.tone}>{state.text}</Badge>
            {!part.enabled && <Badge tone="muted">已停用</Badge>}
          </div>
          <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-ink-3">{part.role || part.nameEn}</p>
        </div>
        <Button
          variant="ghost"
          size="xs"
          disabled={!canGenerate}
          title={!part.enabled ? '部件已停用' : state.status === 'generating' ? '正在生成' : '生成或重新生成'}
          onClick={() => garmentStore.generatePart(part.id)}
        >
          {state.status === 'generating' ? (
            <Loader2 className="h-3 w-3 animate-spin" />
          ) : state.status === 'idle' ? (
            <Wand2 className="h-3 w-3" />
          ) : (
            <RefreshCw className="h-3 w-3" />
          )}
          {state.status === 'idle' ? '生成' : '重生成'}
        </Button>
      </div>

      <div className="flex flex-1 flex-col gap-2 p-2.5">
        {thumb ? (
          <button type="button" onClick={preview} className="cursor-zoom-in overflow-hidden rounded-lg border border-line">
            <AsyncImage blob={thumb} alt={part.name} className="h-40 w-full object-contain" />
          </button>
        ) : (
          <div className="flex h-40 items-center justify-center rounded-lg border border-dashed border-line text-ink-3">
            {state.status === 'generating' ? (
              <Loader2 className="h-5 w-5 animate-spin" />
            ) : state.status === 'failed' ? (
              <span className="px-3 text-center text-[11px] text-danger">{part.error || '生成失败'}</span>
            ) : (
              <ImageIcon className="h-5 w-5 opacity-40" />
            )}
          </div>
        )}
        {state.status === 'generating' && <ProgressBar value={state.progress} />}

        <details className="mt-auto">
          <summary className="cursor-pointer text-[10px] text-ink-3">查看 Prompt</summary>
          <textarea
            defaultValue={part.prompt}
            rows={4}
            onBlur={(event) => garmentStore.updatePart(part.id, { prompt: event.target.value })}
            className="mt-1.5 w-full resize-y p-2 text-[11px] leading-relaxed"
          />
        </details>

        <div className="flex items-center justify-between gap-2 text-[10px] text-ink-3">
          <span>{part.taskId ? `任务 ${part.taskId.slice(-6)}` : '未生成'}</span>
          <Button variant="ghost" size="xs" disabled={state.images.length === 0} onClick={() => void download()}>
            <Download className="h-3 w-3" /> 下载
          </Button>
        </div>
      </div>
    </article>
  )
}

export function PartsStep() {
  const project = useGarmentStoreSelector((state) =>
    state.activeProjectId ? state.projects[state.activeProjectId] : undefined,
  )
  const { error } = useGarmentStore()
  const main = useStore()

  if (!project?.spec || project.parts.length === 0) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 text-ink-3">
        <p className="text-sm">还没有可生成的部件</p>
        <Button variant="primary" onClick={() => garmentStore.setStep(1)}>
          先完成拆解
        </Button>
      </div>
    )
  }

  const stats = countGarmentParts(project.parts)
  const refs = pickPartRefs(project.sources)
  const doneIds = project.parts.flatMap((part) => {
    const task = part.taskId ? main.tasks[part.taskId] : undefined
    return task?.imageIds ?? []
  })

  return (
    <div className="mx-auto flex w-full max-w-[1400px] flex-col gap-3 p-4">
      <section className="rounded-xl border border-line bg-panel p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold text-ink">部件图</span>
              <Badge tone="muted">
                {stats.done}/{stats.total} 完成
              </Badge>
              <span className="text-[11px] text-ink-3">参考图 {refs.length} 张（正面 → 背面 → 细节）</span>
            </div>
            <p className="mt-1 text-[11px] leading-relaxed text-ink-3">
              每个部件单独生成，白底隔离，不出现 logo、文字和人台。生成任务走主生图端点。
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="w-28">
              <Select
                size="sm"
                value={project.params.size}
                options={SIZE_OPTIONS}
                onChange={(value) => garmentStore.setParams({ size: value })}
              />
            </div>
            <div className="w-24">
              <Select
                size="sm"
                value={project.params.quality}
                options={QUALITY_OPTIONS}
                onChange={(value) => garmentStore.setParams({ quality: value })}
              />
            </div>
            <Button variant="primary" size="sm" onClick={() => garmentStore.generateAllParts()}>
              <Wand2 className="h-3.5 w-3.5" /> 全部生成
            </Button>
            <Button
              variant="ghost"
              size="sm"
              disabled={doneIds.length === 0}
              onClick={() => store.openLightbox(doneIds, 0)}
            >
              预览已生成
            </Button>
          </div>
        </div>
      </section>

      {error && (
        <div className="rounded-lg bg-danger-soft px-3 py-2 text-[12px] leading-relaxed text-danger">{error}</div>
      )}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
        {project.parts.map((part) => (
          <PartCard key={part.id} part={part} />
        ))}
      </div>

      <div className="flex items-center justify-between gap-2 pb-6">
        <Button variant="ghost" onClick={() => garmentStore.setStep(2)}>
          <ArrowLeft className="h-4 w-4" /> 回到拆解卡
        </Button>
        <Button variant="primary" onClick={() => garmentStore.setStep(4)}>
          下一步：拆解图 <ArrowRight className="h-4 w-4" />
        </Button>
      </div>
    </div>
  )
}
