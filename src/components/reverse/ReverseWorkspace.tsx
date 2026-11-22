/**
 * 反推重绘工作区：上传一组原图 → 视觉模型反推 Prompt → 编辑 → 原图参考重绘。
 * 结果任务复用主 store 的 tasks/images，因此历史、灯箱、下载和删除都能直接用。
 */
import { useEffect, useRef, useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  ImagePlus,
  Loader2,
  RefreshCw,
  ScanSearch,
  Settings,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react'
import { reverseStore, useReverseStore } from '../../store/reverseStore'
import { store, useStore } from '../../store/store'
import { BlobImage } from '../manga/blob-image'
import { Badge, Button, Field, Modal, ProgressBar, Select } from '../ui'
import {
  BACKGROUND_OPTIONS,
  FORMAT_OPTIONS,
  QUALITY_OPTIONS,
  SIZE_OPTIONS,
  type ReverseItem,
} from '../../lib/types'
import { downloadBlobAs, formatBytes } from '../../lib/image-utils'
import { VisionSettingsDialog } from './VisionSettingsDialog'

const TASK_STATUS_TEXT: Record<string, string> = {
  running: '重绘中',
  completed: '已完成',
  partial: '部分完成',
  failed: '重绘失败',
  cancelled: '已取消',
}

function itemStatus(item: ReverseItem): { text: string; tone: 'muted' | 'accent' | 'success' | 'warn' | 'danger' } {
  if (item.status === 'reversing') return { text: '反推中', tone: 'accent' }
  if (item.status === 'failed') return { text: '反推失败', tone: 'danger' }
  if (item.prompt.trim()) return { text: '已反推', tone: 'success' }
  return { text: '待反推', tone: 'muted' }
}

export function ReverseWorkspace() {
  const { loaded, project, settings, error, reversingCount } = useReverseStore()
  const main = useStore()
  const [dragging, setDragging] = useState(false)
  const [compare, setCompare] = useState<ReverseItem | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    void reverseStore.init()
  }, [])

  const items = project?.items ?? []
  const readyCount = items.filter((item) => item.prompt.trim()).length
  const resultCount = items.filter((item) => item.taskId).length
  const totalBytes = items.reduce((sum, item) => sum + item.sourceBlob.size, 0)
  const canAdd = items.length < 10 && !main.demo

  const addFiles = (files: FileList | File[] | null | undefined) => {
    if (!files || files.length === 0) return
    void reverseStore.addFiles(files)
  }

  const downloadAll = async () => {
    let n = 0
    for (const item of items) {
      if (!item.taskId) continue
      const task = main.tasks[item.taskId]
      for (const imageId of task?.imageIds ?? item.resultImageIds ?? []) {
        const image = await store.getFullImage(imageId)
        if (image?.blob) {
          downloadBlobAs(image.blob, `reverse-${item.position + 1}-${imageId}.${image.mime?.split('/')[1] ?? 'png'}`)
          n++
        }
      }
    }
    if (n === 0) store.log('warn', '还没有可下载的重绘结果')
  }

  const clearProject = () => {
    if (items.length === 0) return
    store.requestConfirm({
      title: '清空反推项目',
      message: '将删除当前项目的原图、反推 Prompt 和任务映射；已经生成的历史任务与图片会保留。',
      confirmText: '清空',
      run: () => reverseStore.clearProject(),
    })
  }

  if (!loaded) {
    return <div className="flex h-full items-center justify-center text-sm text-ink-3">正在加载反推项目…</div>
  }

  return (
    <section className="flex h-full min-h-0 w-full flex-col overflow-y-auto">
      <div className="border-b border-line bg-panel px-4 py-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <ScanSearch className="h-4 w-4 text-accent" />
              <h2 className="text-sm font-semibold text-ink">反推重绘</h2>
              <Badge tone={settings.visionModel ? 'success' : 'warn'}>
                {settings.visionModel || '未配置视觉模型'}
              </Badge>
            </div>
            <p className="mt-1 text-[11px] leading-relaxed text-ink-3">
              上传一组原图，逐张反推可编辑 Prompt，再以原图为参考重新生成。
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="ghost" size="sm" onClick={() => reverseStore.openSettings()}>
              <Settings className="h-3.5 w-3.5" /> 反推设置
            </Button>
            <Button
              variant="default"
              size="sm"
              disabled={main.demo || items.length === 0 || !!reversingCount}
              onClick={() => void reverseStore.reverseAll()}
            >
              {reversingCount ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ScanSearch className="h-3.5 w-3.5" />}
              {reversingCount ? `反推中 ${reversingCount}` : '全部反推'}
            </Button>
            {reversingCount > 0 && (
              <Button variant="ghost" size="sm" onClick={() => reverseStore.cancelReverse()}>
                取消反推
              </Button>
            )}
            <Button
              variant="primary"
              size="sm"
              disabled={main.demo || readyCount === 0}
              onClick={() => reverseStore.generateAll()}
            >
              <Sparkles className="h-3.5 w-3.5" /> 全部重绘
            </Button>
            <Button variant="ghost" size="sm" disabled={resultCount === 0} onClick={() => void downloadAll()}>
              <Download className="h-3.5 w-3.5" /> 下载结果
            </Button>
            <Button variant="ghost" size="sm" disabled={items.length === 0} onClick={clearProject}>
              <Trash2 className="h-3.5 w-3.5" /> 清空
            </Button>
          </div>
        </div>
      </div>

      <div className="mx-auto w-full max-w-[1500px] flex-1 px-4 py-4">
        {main.demo && (
          <div className="mb-3 flex items-center gap-2 rounded-lg bg-accent-soft px-3 py-2 text-xs text-accent">
            <AlertTriangle className="h-3.5 w-3.5" />
            演示模式不支持上传、反推或重绘；请下载仓库后在本地配置视觉端点。
          </div>
        )}
        {error && (
          <div className="mb-3 flex items-center justify-between gap-3 rounded-lg bg-danger-soft px-3 py-2 text-xs text-danger">
            <span className="min-w-0">{error}</span>
            <button className="shrink-0 cursor-pointer text-danger/70 hover:text-danger" onClick={() => reverseStore.openSettings()}>
              去设置
            </button>
          </div>
        )}

        <div
          onDragOver={(e) => {
            e.preventDefault()
            if (canAdd) setDragging(true)
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault()
            setDragging(false)
            if (canAdd) addFiles(e.dataTransfer.files)
          }}
          onPaste={(e) => {
            if (!canAdd) return
            const files = e.clipboardData.files
            if (files.length > 0) {
              e.preventDefault()
              addFiles(files)
            }
          }}
          tabIndex={0}
          className={`rounded-xl border border-dashed p-4 outline-none transition-colors ${
            dragging ? 'border-accent bg-accent-soft' : 'border-line bg-panel/40'
          } ${canAdd ? 'cursor-pointer hover:border-accent' : 'opacity-70'}`}
          onClick={() => canAdd && fileRef.current?.click()}
        >
          <input
            ref={fileRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            multiple
            className="hidden"
            onChange={(e) => {
              addFiles(e.target.files)
              e.currentTarget.value = ''
            }}
          />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-accent-soft text-accent">
                <ImagePlus className="h-5 w-5" />
              </div>
              <div>
                <div className="text-xs font-medium text-ink">
                  {items.length === 0 ? '上传一组原图' : '继续添加原图'}
                </div>
                <div className="mt-0.5 text-[11px] text-ink-3">
                  点击 / 拖拽 / 粘贴 PNG、JPEG、WebP；最多 10 张，单张 20MB，总计 80MB
                </div>
              </div>
            </div>
            <div className="text-[11px] text-ink-3">
              {items.length}/10 张{items.length ? ` · ${formatBytes(totalBytes)}` : ''}
            </div>
          </div>
        </div>

        {items.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 py-16 text-center text-ink-3">
            <ScanSearch className="h-8 w-8 opacity-40" />
            <p className="text-sm">先上传图片，再逐张反推 Prompt。</p>
            <p className="text-[11px]">反推模型需要在「反推设置」里单独配置，必须支持图片输入。</p>
          </div>
        ) : (
          <>
            {project && (
              <div className="mt-4 grid grid-cols-2 gap-3 rounded-xl border border-line bg-panel p-3 sm:grid-cols-4">
                <Field label="尺寸">
                  <Select
                    value={project.params.size}
                    options={SIZE_OPTIONS}
                    onChange={(size) => reverseStore.updateParams({ ...project.params, size })}
                  />
                </Field>
                <Field label="质量">
                  <Select
                    value={project.params.quality}
                    options={QUALITY_OPTIONS}
                    onChange={(quality) => reverseStore.updateParams({ ...project.params, quality })}
                  />
                </Field>
                <Field label="背景">
                  <Select
                    value={project.params.background}
                    options={BACKGROUND_OPTIONS}
                    onChange={(background) => reverseStore.updateParams({ ...project.params, background })}
                  />
                </Field>
                <Field label="格式">
                  <Select
                    value={project.params.output_format}
                    options={FORMAT_OPTIONS}
                    onChange={(output_format) => reverseStore.updateParams({ ...project.params, output_format })}
                  />
                </Field>
              </div>
            )}

            <div className="mt-4 grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
              {items.map((item) => (
                <ReverseCard
                  key={item.id}
                  item={item}
                  onCompare={() => setCompare(item)}
                  onRemove={() => reverseStore.removeItem(item.id)}
                />
              ))}
            </div>
          </>
        )}
      </div>

      <VisionSettingsDialog />
      <CompareModal item={compare} onClose={() => setCompare(null)} />
    </section>
  )
}

function ReverseCard({
  item,
  onCompare,
  onRemove,
}: {
  item: ReverseItem
  onCompare: () => void
  onRemove: () => void
}) {
  const { tasks, images, demo } = useStore()
  const task = item.taskId ? tasks[item.taskId] : undefined
  const resultImages = task?.imageIds.map((id) => images[id]).filter(Boolean) ?? []
  const progress = resultImages.length
    ? Math.round(
        resultImages.reduce((sum, image) => sum + (image.status === 'done' ? 100 : image.progress), 0) /
          resultImages.length,
      )
    : 0
  const status = itemStatus(item)

  const download = async () => {
    for (const image of resultImages) {
      const full = await store.getFullImage(image.id)
      if (full?.blob) downloadBlobAs(full.blob, `reverse-${item.position + 1}-${image.id}.${full.mime?.split('/')[1] ?? 'png'}`)
    }
  }

  return (
    <article className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-line bg-panel">
      <div className="flex items-start gap-3 border-b border-line p-3">
        <button
          onClick={onCompare}
          disabled={resultImages.length === 0}
          title={resultImages.length ? '对比原图与结果' : '还没有重绘结果'}
          className="shrink-0 cursor-pointer disabled:cursor-default"
        >
          <BlobImage blob={item.sourceThumb} className="h-16 w-16 rounded-lg object-cover" alt={`原图 ${item.position + 1}`} />
        </button>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-1.5">
              <span className="text-[11px] text-ink-3">#{item.position + 1}</span>
              <Badge tone={status.tone}>{status.text}</Badge>
              {task && (
                <Badge tone={task.status === 'completed' ? 'success' : task.status === 'failed' ? 'danger' : 'accent'}>
                  {TASK_STATUS_TEXT[task.status] ?? task.status}
                </Badge>
              )}
            </div>
            <button
              onClick={onRemove}
              title="移除这张原图"
              className="shrink-0 cursor-pointer rounded p-1 text-ink-3 hover:bg-danger-soft hover:text-danger"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="mt-1 truncate text-[11px] text-ink-3">
            {formatBytes(item.sourceBlob.size)} · {item.sourceBlob.type.replace('image/', '')}
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <Button
              variant="default"
              size="xs"
              disabled={demo || item.status === 'reversing'}
              onClick={() => void reverseStore.reverseItem(item.id)}
            >
              {item.status === 'reversing' ? <Loader2 className="h-3 w-3 animate-spin" /> : <RefreshCw className="h-3 w-3" />}
              {item.status === 'ready' || item.status === 'failed' ? '重新反推' : '反推'}
            </Button>
            <Button
              variant="primary"
              size="xs"
              disabled={demo || !item.prompt.trim()}
              onClick={() => reverseStore.generateItem(item.id)}
            >
              <Sparkles className="h-3 w-3" /> {task ? '重新生成' : '重绘'}
            </Button>
            {resultImages.length > 0 && (
              <>
                <Button variant="ghost" size="xs" onClick={() => store.openLightbox(task?.imageIds ?? [], 0)}>
                  查看
                </Button>
                <Button variant="ghost" size="xs" onClick={() => void download()}>
                  <Download className="h-3 w-3" /> 下载
                </Button>
              </>
            )}
          </div>
        </div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-3 p-3">
        <textarea
          value={item.prompt}
          onChange={(e) => reverseStore.updatePrompt(item.id, e.target.value)}
          placeholder="反推后的 Prompt 会显示在这里，可直接编辑…"
          className="min-h-28 w-full resize-y p-2.5 text-[12px] leading-relaxed"
        />

        {item.error && <div className="rounded-lg bg-danger-soft px-2.5 py-2 text-[11px] text-danger">{item.error}</div>}
        {item.warning && <div className="rounded-lg bg-warn-soft px-2.5 py-2 text-[11px] text-warn">{item.warning}</div>}

        {item.analysis && (
          <details className="rounded-lg border border-line bg-subtle/40 px-2.5 py-2">
            <summary className="cursor-pointer text-[11px] font-medium text-ink-2">结构化分析</summary>
            <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-2 gap-y-1 text-[11px] leading-relaxed">
              {(
                [
                  ['主体', item.analysis.subject],
                  ['风格', item.analysis.style],
                  ['构图', item.analysis.composition],
                  ['光线', item.analysis.lighting],
                  ['色彩', item.analysis.color],
                  ['文字', item.analysis.text],
                  ['负面', item.analysis.negative],
                ] as const
              )
                .filter(([, value]) => value)
                .map(([label, value]) => (
                  <div key={label} className="contents">
                    <dt className="text-ink-3">{label}</dt>
                    <dd className="min-w-0 text-ink-2">{value}</dd>
                  </div>
                ))}
            </dl>
          </details>
        )}

        {resultImages.length > 0 && (
          <div className="mt-auto">
            {task?.status === 'running' && <ProgressBar value={progress} />}
            <div className="mt-1 flex items-center justify-between text-[11px] text-ink-3">
              <span>{task?.status === 'running' ? `重绘进度 ${progress}%` : `${resultImages.length} 张结果`}</span>
              {task?.status === 'completed' && (
                <span className="flex items-center gap-1 text-success">
                  <CheckCircle2 className="h-3 w-3" /> 已保存到历史
                </span>
              )}
            </div>
            <div className="mt-2 flex gap-2">
              {resultImages.map((image) => (
                <button
                  key={image.id}
                  onClick={() => store.openLightbox(task?.imageIds ?? [image.id], Math.max(0, task?.imageIds.indexOf(image.id) ?? 0))}
                  className="h-16 w-16 overflow-hidden rounded-lg border border-line cursor-zoom-in"
                >
                  <BlobImage blob={image.thumbBlob} className="h-full w-full object-cover" alt="重绘结果" />
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </article>
  )
}

function CompareModal({ item, onClose }: { item: ReverseItem | null; onClose: () => void }) {
  const { tasks, images } = useStore()
  const task = item?.taskId ? tasks[item.taskId] : undefined
  const result = task?.imageIds.map((id) => images[id]).find((image) => image?.thumbBlob)

  return (
    <Modal open={!!item} onClose={onClose} title="原图 / 重绘结果" width="max-w-3xl">
      {item && (
        <div className="grid grid-cols-2 gap-3">
          <div className="min-w-0">
            <div className="mb-1.5 text-[11px] font-medium text-ink-2">原图</div>
            <div className="overflow-hidden rounded-lg border border-line bg-subtle">
              <BlobImage blob={item.sourceBlob} className="max-h-[60vh] w-full object-contain" alt="原图" />
            </div>
          </div>
          <div className="min-w-0">
            <div className="mb-1.5 text-[11px] font-medium text-ink-2">重绘结果</div>
            <div className="flex min-h-40 items-center justify-center overflow-hidden rounded-lg border border-line bg-subtle">
              {result?.thumbBlob ? (
                <BlobImage blob={result.thumbBlob} className="max-h-[60vh] w-full object-contain" alt="重绘结果" />
              ) : (
                <span className="text-xs text-ink-3">还没有结果</span>
              )}
            </div>
          </div>
        </div>
      )}
    </Modal>
  )
}
