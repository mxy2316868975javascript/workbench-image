/**
 * 反推重绘工作区：
 * - 组图策划：导入笔记 → 定风格与 IP → 写文案与画面 → 出组图。
 * - 逐张反推：保留原有的单图反推与重绘。
 * 两条流程共用一个项目，但通过模式切换隔离主操作。
 */
import { useEffect, useRef, useState } from 'react'
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Download,
  ImagePlus,
  Link2,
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
import { AsyncImage, ImageViewer } from '../viewer'
import { Badge, Button, Field, Modal, ProgressBar, Select } from '../ui'
import {
  BACKGROUND_OPTIONS,
  FORMAT_OPTIONS,
  QUALITY_OPTIONS,
  SIZE_OPTIONS,
  type ReverseItem,
} from '../../lib/types'
import { downloadBlobAs, formatBytes } from '../../lib/image-utils'
import { extractXhsShareUrl } from '../../lib/xhs'
import { XhsImportDialog } from './XhsImportDialog'
import { SharedStylePanel } from './SharedStylePanel'
import { GroupPlanPanel } from './GroupPlanPanel'
import { GroupGenerationPanel } from './GroupGenerationPanel'
import { GroupFlowStepper } from './GroupFlowStepper'
import { ReverseModeSwitch, type ReverseMode } from './ReverseModeSwitch'
import { AnalysisDetails } from './AnalysisDetails'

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
  const {
    loaded,
    project,
    error,
    reversingCount,
    groupReversing,
    articleGenerating,
    ipLibrary,
    effectiveModel,
    effectiveModelSource,
  } = useReverseStore()
  const main = useStore()
  const [mode, setMode] = useState<ReverseMode>(() => {
    try {
      return localStorage.getItem('reverse-mode') === 'per-image' ? 'per-image' : 'group'
    } catch {
      return 'group'
    }
  })
  const [dragging, setDragging] = useState(false)
  const [compare, setCompare] = useState<ReverseItem | null>(null)
  const [previewIndex, setPreviewIndex] = useState<number | null>(null)
  const [xhsOpen, setXhsOpen] = useState(false)
  const [xhsText, setXhsText] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    void reverseStore.init()
  }, [])

  useEffect(() => {
    try {
      localStorage.setItem('reverse-mode', mode)
    } catch {
      // 本地存储不可用不影响使用
    }
  }, [mode])

  const items = project?.items ?? []
  const readyCount = items.filter((item) => item.prompt.trim()).length
  const resultCount = items.filter((item) => item.taskId).length
  const totalBytes = items.reduce((sum, item) => sum + item.sourceBlob.size, 0)
  const canAdd = !main.demo
  const groupPlan = project?.groupPlan
  const sectionCount = groupPlan?.sections.length ?? 0
  const generatedCount = groupPlan?.sections.filter((section) => {
    const task = section.taskId ? main.tasks[section.taskId] : undefined
    return task?.status === 'completed' || task?.status === 'partial'
  }).length ?? 0
  const hasStyle = !!project?.sharedPrompt?.trim()
  const styleReady = hasStyle && project?.stylePromptVersion === 2
  const selectedIp = ipLibrary.find((ip) => ip.id === project?.selectedIpId)
  const hasIp = !!selectedIp && (!!selectedIp.sheetBlob || !!selectedIp.templateId)
  const hasVisuals = !!groupPlan?.visualsGeneratedAt &&
    groupPlan.promptVersion === 3 &&
    !!groupPlan.imageSeriesTitle?.trim() &&
    groupPlan.sections.every((section) => !!section.imagePrompt.trim() && !!section.imageText.trim())
  const modelLabel = effectiveModel
    ? `${effectiveModel} · ${effectiveModelSource === 'text' ? '文本端点' : '视觉端点'}`
    : '未配置反推模型'
  const projectLabel = project?.sourceNote?.title || project?.name || '未命名项目'
  const sourceAuthor = project?.sourceNote?.author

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
    if (items.length === 0 && !groupPlan) return
    store.requestConfirm({
      title: '清空当前项目',
      message:
        '将删除当前项目的原图、单张 Prompt、纯风格总结、IP 选择、文章/分段/画面方案、图上文案和任务映射；IP 库里的角色和已经生成的历史任务会保留。',
      confirmText: '清空',
      run: () => reverseStore.clearProject(),
    })
  }

  const openXhs = (text = '') => {
    setXhsText(text)
    setXhsOpen(true)
  }

  const scrollToStep = (step: number) => {
    document.getElementById(`group-step-${step}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  if (!loaded) {
    return <div className="flex h-full items-center justify-center text-sm text-ink-3">正在加载反推项目…</div>
  }

  return (
    <section className="flex h-full min-h-0 w-full flex-col overflow-y-auto">
      <input
        ref={fileRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        multiple
        className="hidden"
        onChange={(event) => {
          addFiles(event.target.files)
          event.currentTarget.value = ''
        }}
      />

      <div className="border-b border-line bg-panel px-4 py-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <ScanSearch className="h-4 w-4 text-accent" />
              <h2 className="text-sm font-semibold text-ink">反推重绘</h2>
              <Badge tone={effectiveModel ? 'success' : 'warn'}>{modelLabel}</Badge>
            </div>
            {mode === 'group' ? (
              <p className="mt-1 text-[11px] leading-relaxed text-ink-3">
                {project?.sourceNote?.title ? `${projectLabel}${sourceAuthor ? ` · ${sourceAuthor}` : ''} · ` : ''}
                导入笔记 → 定风格与 IP → 写文案与画面 → 出组图
              </p>
            ) : (
              <p className="mt-1 text-[11px] leading-relaxed text-ink-3">
                上传一组原图，逐张反推 Prompt，再以原图为参考重绘。
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <ReverseModeSwitch mode={mode} onChange={setMode} />
            {mode === 'group' ? (
              <>
                <Button variant="ghost" size="sm" onClick={() => reverseStore.openSettings()}>
                  <Settings className="h-3.5 w-3.5" /> 反推设置
                </Button>
                <Button variant="ghost" size="sm" disabled={items.length === 0 && !groupPlan} onClick={clearProject}>
                  <Trash2 className="h-3.5 w-3.5" /> 清空
                </Button>
              </>
            ) : (
              <>
                <Button variant="ghost" size="sm" disabled={main.demo} title="粘贴小红书链接导入图片" onClick={() => openXhs()}>
                  <Link2 className="h-3.5 w-3.5" /> 从小红书导入
                </Button>
                <Button variant="ghost" size="sm" onClick={() => reverseStore.openSettings()}>
                  <Settings className="h-3.5 w-3.5" /> 反推设置
                </Button>
                <Button
                  variant="default"
                  size="sm"
                  disabled={main.demo || items.length === 0 || !!reversingCount || groupReversing || articleGenerating}
                  onClick={() => void reverseStore.reverseAll()}
                >
                  {reversingCount ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ScanSearch className="h-3.5 w-3.5" />}
                  {reversingCount ? `逐张反推中 ${reversingCount}` : '逐张反推'}
                </Button>
                {(reversingCount > 0 || groupReversing || articleGenerating) && (
                  <Button variant="ghost" size="sm" onClick={() => reverseStore.cancelReverse()}>
                    {groupReversing ? '取消一起反推' : articleGenerating ? '取消文案生成' : '取消反推'}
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
                <Button variant="ghost" size="sm" disabled={items.length === 0 && !groupPlan} onClick={clearProject}>
                  <Trash2 className="h-3.5 w-3.5" /> 清空
                </Button>
              </>
            )}
          </div>
        </div>
      </div>

      <div className="mx-auto w-full max-w-[1500px] flex-1 px-4 py-4">
        {main.demo && (
          <div className="mb-3 flex items-center gap-2 rounded-lg bg-accent-soft px-3 py-2 text-xs text-accent">
            <AlertTriangle className="h-3.5 w-3.5" />
            演示模式不支持上传、反推或生成；请下载仓库后在本地配置端点。
          </div>
        )}
        {mode === 'per-image' && error && (
          <div className="mb-3 flex items-center justify-between gap-3 rounded-lg bg-danger-soft px-3 py-2 text-xs text-danger">
            <span className="min-w-0">{error}</span>
            <button className="shrink-0 cursor-pointer text-danger/70 hover:text-danger" onClick={() => reverseStore.openSettings()}>
              去设置
            </button>
          </div>
        )}

        {mode === 'group' ? (
          <>
            <GroupFlowStepper
              itemCount={items.length}
              hasStyle={styleReady}
              hasIp={hasIp}
              hasPlan={!!groupPlan}
              hasVisuals={hasVisuals}
              sectionCount={sectionCount}
              generatedCount={generatedCount}
              xiaohei={groupPlan?.outputMode === 'xiaohei'}
              handoffDone={!!groupPlan?.illustrationProjectId}
            />

            <section id="group-step-1" className="mt-4 rounded-xl border border-line bg-panel p-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-accent-soft text-[11px] font-medium text-accent">1</span>
                    <h3 className="text-xs font-semibold text-ink">导入笔记</h3>
                    <Badge tone={items.length > 0 ? 'success' : 'muted'}>{items.length > 0 ? '已完成' : '待开始'}</Badge>
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-ink-3">
                    从小红书导入整篇笔记，或从本地选择一组图片。
                  </p>
                  {project?.sourceNote?.title && (
                    <p className="mt-1 text-[11px] text-ink-2">
                      来源：{projectLabel}
                      {sourceAuthor ? ` · ${sourceAuthor}` : ''}
                    </p>
                  )}
                </div>
                <div className="flex shrink-0 flex-wrap gap-2">
                  <Button
                    variant={items.length > 0 ? 'default' : 'primary'}
                    size="sm"
                    disabled={main.demo}
                    onClick={() => openXhs()}
                  >
                    <Link2 className="h-3.5 w-3.5" /> 从小红书导入
                  </Button>
                  <Button variant="ghost" size="sm" disabled={main.demo} onClick={() => fileRef.current?.click()}>
                    <ImagePlus className="h-3.5 w-3.5" /> 本地添加图片
                  </Button>
                </div>
              </div>

              {items.length > 0 ? (
                <div className="mt-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-3">
                    <span>
                      已导入 {items.length} 张 · {formatBytes(totalBytes)} ·{' '}
                      <button
                        type="button"
                        onClick={() => setPreviewIndex(0)}
                        className="cursor-pointer text-accent hover:underline"
                      >
                        预览全部
                      </button>
                    </span>
                    <span>下一步：定风格与 IP</span>
                  </div>
                  <div className="mt-2 flex gap-2 overflow-x-auto pb-1">
                    {items.slice(0, 8).map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        title={`预览原图 ${item.position + 1}`}
                        onClick={() => setPreviewIndex(item.position)}
                        className="shrink-0 cursor-zoom-in rounded-lg"
                      >
                        <AsyncImage
                          blob={item.sourceThumb}
                          className="h-16 w-16 rounded-lg object-cover"
                          alt={`原图 ${item.position + 1}`}
                        />
                      </button>
                    ))}
                    {items.length > 8 && (
                      <button
                        type="button"
                        title="预览后面的原图"
                        onClick={() => setPreviewIndex(8)}
                        className="flex h-16 w-16 shrink-0 cursor-pointer items-center justify-center rounded-lg bg-subtle text-[11px] text-ink-3 hover:bg-hover"
                      >
                        +{items.length - 8}
                      </button>
                    )}
                  </div>
                  <div className="mt-3 flex justify-end border-t border-line pt-3">
                    <Button variant="primary" size="sm" onClick={() => scrollToStep(2)}>
                      下一步：定风格与 IP <ArrowRight className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              ) : (
                <p className="mt-2 text-[11px] text-ink-3">还没有图片。先从一篇小红书笔记开始。</p>
              )}
            </section>

            <SharedStylePanel />
            <GroupPlanPanel />
            <GroupGenerationPanel />
          </>
        ) : (
          <>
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
                  return
                }
                const text = e.clipboardData.getData('text/plain')
                if (extractXhsShareUrl(text)) {
                  e.preventDefault()
                  openXhs(text.trim())
                }
              }}
              tabIndex={0}
              className={`rounded-xl border border-dashed p-4 outline-none transition-colors ${
                dragging ? 'border-accent bg-accent-soft' : 'border-line bg-panel/40'
              } ${canAdd ? 'cursor-pointer hover:border-accent' : 'opacity-70'}`}
              onClick={() => canAdd && fileRef.current?.click()}
            >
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
                      点击 / 拖拽 / 粘贴 PNG、JPEG、WebP；单张 20MB，总计 80MB
                    </div>
                  </div>
                </div>
                <div className="text-[11px] text-ink-3">
                  当前 {items.length} 张{items.length ? ` · ${formatBytes(totalBytes)}` : ''}
                </div>
              </div>
            </div>

            {items.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2 py-16 text-center text-ink-3">
                <ScanSearch className="h-8 w-8 opacity-40" />
                <p className="text-sm">先上传图片，再逐张反推 Prompt。</p>
                <p className="text-[11px]">逐张反推和重绘只在这个模式里显示；组图策划请切换到上方模式。</p>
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
                      onPreview={() => setPreviewIndex(item.position)}
                      onCompare={() => setCompare(item)}
                      onRemove={() => reverseStore.removeItem(item.id)}
                    />
                  ))}
                </div>
              </>
            )}
          </>
        )}
      </div>

      {previewIndex !== null && (
        <ImageViewer
          items={items.map((item) => ({
            id: item.id,
            src: item.sourceBlob,
            title: `原图 ${item.position + 1}`,
            caption: item.prompt.trim() || undefined,
          }))}
          index={previewIndex}
          onIndexChange={setPreviewIndex}
          onClose={() => setPreviewIndex(null)}
          active={main.workspace === 'reverse'}
          title={project?.sourceNote?.title || '导入原图'}
          download
        />
      )}
      <XhsImportDialog
        open={xhsOpen}
        onClose={() => setXhsOpen(false)}
        initialText={xhsText}
        onImported={() => {
          if (mode === 'group') {
            setTimeout(() => scrollToStep(2), 150)
          }
        }}
      />
      <CompareModal item={compare} onClose={() => setCompare(null)} />
    </section>
  )
}

function ReverseCard({
  item,
  onPreview,
  onCompare,
  onRemove,
}: {
  item: ReverseItem
  onPreview: () => void
  onCompare: () => void
  onRemove: () => void
}) {
  const { tasks, images, demo } = useStore()
  const { groupReversing, articleGenerating } = useReverseStore()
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
          onClick={onPreview}
          title="预览原图"
          className="shrink-0 cursor-zoom-in"
        >
          <AsyncImage blob={item.sourceThumb} className="h-16 w-16 rounded-lg object-cover" alt={`原图 ${item.position + 1}`} />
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
              disabled={demo || item.status === 'reversing' || groupReversing || articleGenerating}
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
                <Button variant="ghost" size="xs" onClick={onCompare}>
                  对比
                </Button>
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

        <AnalysisDetails analysis={item.analysis} />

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
                  <AsyncImage blob={image.thumbBlob} className="h-full w-full object-cover" alt="重绘结果" />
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
              <AsyncImage blob={item.sourceBlob} className="max-h-[60vh] w-full object-contain" alt="原图" />
            </div>
          </div>
          <div className="min-w-0">
            <div className="mb-1.5 text-[11px] font-medium text-ink-2">重绘结果</div>
            <div className="flex min-h-40 items-center justify-center overflow-hidden rounded-lg border border-line bg-subtle">
              {result?.thumbBlob ? (
                <AsyncImage blob={result.thumbBlob} className="max-h-[60vh] w-full object-contain" alt="重绘结果" />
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
