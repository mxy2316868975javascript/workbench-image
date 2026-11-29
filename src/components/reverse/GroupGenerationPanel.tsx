import { useState } from 'react'
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  ImageIcon,
  Loader2,
  RefreshCw,
  Sparkles,
  UserRound,
  X,
} from 'lucide-react'
import { reverseStore, useReverseStore } from '../../store/reverseStore'
import { store, useStore } from '../../store/store'
import { illustrationStore } from '../../store/illustrationStore'
import {
  buildGroupPlanMarkdown,
  buildGroupSectionPrompt,
  collectGroupImageEntries,
} from '../../lib/group-generation'
import { downloadBlobAs } from '../../lib/image-utils'
import { AsyncImage } from '../viewer'
import {
  BACKGROUND_OPTIONS,
  FORMAT_OPTIONS,
  QUALITY_OPTIONS,
  SIZE_OPTIONS,
  type ReverseArticleSection,
} from '../../lib/types'
import { Badge, Button, Field, ProgressBar, Select } from '../ui'

async function copyText(value: string): Promise<boolean> {
  if (!value.trim()) return false
  try {
    await navigator.clipboard.writeText(value)
    return true
  } catch {
    return false
  }
}

function taskLabel(status?: string): { text: string; tone: 'muted' | 'accent' | 'success' | 'warn' | 'danger' } {
  if (status === 'running') return { text: '生成中', tone: 'accent' }
  if (status === 'completed') return { text: '已完成', tone: 'success' }
  if (status === 'partial') return { text: '部分完成', tone: 'warn' }
  if (status === 'failed') return { text: '失败', tone: 'danger' }
  if (status === 'cancelled') return { text: '已取消', tone: 'muted' }
  return { text: '待生成', tone: 'muted' }
}

function scrollToStep(step: number) {
  document.getElementById(`group-step-${step}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

export function GroupGenerationPanel() {
  const {
    project,
    groupImageError,
    ipLibrary,
    useIpReference,
    articleGenerating,
    visualsGenerating,
    groupReversing,
    reversingCount,
  } = useReverseStore()
  const main = useStore()
  const plan = project?.groupPlan
  const sections = plan?.sections ?? []
  const total = sections.length
  const selectedIp = ipLibrary.find((ip) => ip.id === project?.selectedIpId)
  const ipReady = !!selectedIp && (!!selectedIp.sheetBlob || !!selectedIp.templateId)
  const [sampleFirst, setSampleFirst] = useState(true)
  const [copied, setCopied] = useState(false)

  if (plan?.outputMode === 'xiaohei') {
    return (
      <section id="group-step-4" className="mt-4 rounded-xl border border-line bg-panel p-4">
        <div className="flex items-center gap-2 text-xs font-semibold text-ink-2">
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-accent-soft text-[11px] font-medium text-accent">4</span>
          出图
          <Badge tone={plan.illustrationProjectId ? 'success' : 'warn'}>
            {plan.illustrationProjectId ? '配图项目已创建' : '未创建配图'}
          </Badge>
        </div>
        <p className="mt-2 text-[11px] leading-relaxed text-ink-3">
          小黑 shot list、生成、QA 和导出在「正文配图」工作区完成；这里不再重复一套组图流程。
        </p>
        {plan.illustrationProjectId ? (
          <div className="mt-3">
            <Button
              variant="primary"
              size="sm"
              onClick={async () => {
                await illustrationStore.openProject(plan.illustrationProjectId!)
                store.setWorkspace('manga')
              }}
            >
              打开正文配图 <Sparkles className="h-3.5 w-3.5" />
            </Button>
          </div>
        ) : (
          <div className="mt-3 rounded-lg bg-warn-soft px-2.5 py-2 text-[11px] leading-relaxed text-warn">
            先回到第 3 步，点「生成小黑配图并打开」创建配图项目。
          </div>
        )}
      </section>
    )
  }

  if (!plan) {
    return (
      <section id="group-step-4" className="mt-4 rounded-xl border border-dashed border-line bg-panel/40 p-4">
        <div className="flex items-center gap-2 text-xs font-semibold text-ink-2">
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-subtle text-[11px] text-ink-3">4</span>
          出组图
        </div>
        <p className="mt-2 text-[11px] text-ink-3">先完成第 3 步「写文案与画面」，这里会按分段生成单幅组图。</p>
      </section>
    )
  }

  const hasVisuals = !!plan.visualsGeneratedAt &&
    plan.promptVersion === 3 &&
    !!plan.imageSeriesTitle?.trim() &&
    sections.every((section) => !!section.imagePrompt.trim() && !!section.imageText.trim())
  const visualsStale = hasVisuals && (
    (!!plan.articleUpdatedAt && !!plan.visualsGeneratedAt && plan.visualsGeneratedAt < plan.articleUpdatedAt) ||
    (!!plan.ipId && selectedIp?.id !== plan.ipId) ||
    (!!plan.visualsGeneratedAt && !!selectedIp && selectedIp.updatedAt > plan.visualsGeneratedAt) ||
    (!!project?.styleUpdatedAt && project.styleUpdatedAt > plan.createdAt)
  )

  if (plan.promptVersion !== 3 || !hasVisuals) {
    return (
      <section id="group-step-4" className="mt-4 rounded-xl border border-dashed border-line bg-panel/40 p-4">
        <div className="flex items-center gap-2 text-xs font-semibold text-ink-2">
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-subtle text-[11px] text-ink-3">4</span>
          出组图
        </div>
        <div className="mt-2 flex items-start gap-2 rounded-lg bg-warn-soft px-2.5 py-2 text-[11px] leading-relaxed text-warn">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>
            {plan.promptVersion !== 3
              ? '这是旧版组图方案，缺少图上文案和系列标题。文章会保留，请回第 3 步点「补充图上文案」重新生成画面方案。'
              : '画面方案还没有完成，请先在第三步生成每段画面提示和图上短句。'}
          </span>
        </div>
        <div className="mt-3 flex justify-end">
          <Button variant="default" size="sm" onClick={() => scrollToStep(3)}>
            回到第 3 步
          </Button>
        </div>
      </section>
    )
  }

  const taskFor = (section: ReverseArticleSection) => (section.taskId ? main.tasks[section.taskId] : undefined)
  const generatedCount = sections.filter((section) => {
    const status = taskFor(section)?.status
    return status === 'completed' || status === 'partial'
  }).length
  const runningCount = sections.filter((section) => taskFor(section)?.status === 'running').length
  const failedCount = sections.filter((section) => {
    const status = taskFor(section)?.status
    return status === 'failed' || status === 'cancelled'
  }).length
  const hasAnyTask = sections.some((section) => section.taskId)
  const allDone = total > 0 && generatedCount === total
  const sampleSection = sections[0]
  const sampleTask = sampleSection ? taskFor(sampleSection) : undefined
  const sampleDone = !!sampleTask && (sampleTask.status === 'completed' || sampleTask.status === 'partial')
  const onlySample = !!sampleSection?.taskId && sections.slice(1).every((section) => !section.taskId)
  const imageModel = main.settings.model.trim()
  const busy = articleGenerating || visualsGenerating || groupReversing || reversingCount > 0
  const canGenerate = !!imageModel && ipReady && !visualsStale && !busy && sections.length > 0
  const groupImageEntries = collectGroupImageEntries(sections, main.tasks).filter(
    (entry) => main.images[entry.imageId]?.status === 'done',
  )
  const groupImageIds = groupImageEntries.map((entry) => entry.imageId)
  const openSectionPreview = (sectionIndex: number) => {
    const entry = groupImageEntries.find((item) => item.sectionIndex === sectionIndex)
    if (!entry) return
    const index = groupImageIds.indexOf(entry.imageId)
    if (index >= 0) store.openLightbox(groupImageIds, index)
  }

  const copyPromptPack = async () => {
    if (!selectedIp) return
    const text = sections
      .map((section, index) =>
        buildGroupSectionPrompt({
          stylePrompt: plan.groupPrompt,
          seriesTitle: plan.imageSeriesTitle ?? '',
          ip: selectedIp,
          section,
          index,
          total,
          useIpReference,
        }),
      )
      .join('\n\n---\n\n')
    if (await copyText(text)) {
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    }
  }

  const downloadAll = async () => {
    let count = 0
    for (let index = 0; index < sections.length; index++) {
      const task = taskFor(sections[index])
      const imageId = task?.imageIds?.[0]
      if (!imageId) continue
      const full = await store.getFullImage(imageId)
      if (!full?.blob) continue
      const ext = full.mime?.split('/')[1] ?? 'png'
      downloadBlobAs(full.blob, `group-${String(index + 1).padStart(2, '0')}.${ext}`)
      count++
    }
    if (count === 0) store.log('warn', '还没有可下载的组图')
  }

  const exportPlan = () => {
    const markdown = buildGroupPlanMarkdown(project, selectedIp)
    if (!markdown) return
    downloadBlobAs(new Blob([markdown], { type: 'text/markdown;charset=utf-8' }), 'group-plan.md')
  }

  const statusTone = allDone ? 'success' : runningCount > 0 ? 'accent' : failedCount > 0 ? 'warn' : 'muted'
  const statusText = allDone ? '已全部完成' : runningCount > 0 ? `生成中 ${runningCount}` : hasAnyTask ? `已生成 ${generatedCount}/${total}` : '待生成'

  return (
    <section id="group-step-4" className="mt-4 rounded-xl border border-line bg-panel p-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-accent-soft text-[11px] font-medium text-accent">4</span>
            <h3 className="text-xs font-semibold text-ink">出组图</h3>
            <Badge tone={statusTone}>{statusText}</Badge>
          </div>
          <p className="mt-1 text-[11px] leading-relaxed text-ink-3">
            按文案分段生成 {total} 张单幅插画，每段一张；IP 负责角色一致，纯风格 Prompt 负责画风统一。
          </p>
        </div>
        {runningCount > 0 && (
          <Button variant="ghost" size="sm" onClick={() => reverseStore.cancelGroupGeneration()}>
            <X className="h-3.5 w-3.5" /> 取消生成
          </Button>
        )}
      </div>

      {groupImageError && (
        <div className="mt-3 rounded-lg bg-danger-soft px-2.5 py-2 text-[11px] leading-relaxed text-danger">
          {groupImageError}
        </div>
      )}
      {visualsStale && (
        <div className="mt-3 flex items-start gap-2 rounded-lg bg-warn-soft px-2.5 py-2 text-[11px] leading-relaxed text-warn">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>正文、风格或 IP 已变化，画面方案过期；请回到第 3 步重新生成后再出图。</span>
        </div>
      )}

      {!imageModel && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-warn-soft px-3 py-2 text-[11px] text-warn">
          <span>还没有配置生图模型，暂时只能导出 Prompt 方案。</span>
          <div className="flex gap-2">
            <Button variant="ghost" size="xs" onClick={() => store.openSettings()}>去生图设置</Button>
            <Button variant="ghost" size="xs" disabled={!selectedIp} onClick={() => void copyPromptPack()}>
              {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
              {copied ? '已复制' : '复制全部 Prompt'}
            </Button>
          </div>
        </div>
      )}

      {!hasAnyTask && (
        <div className="mt-3 rounded-lg border border-line bg-subtle/30 p-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex min-w-0 items-start gap-3">
              {selectedIp?.sheetBlob ? (
                <AsyncImage
                  blob={selectedIp.sheetBlob}
                  className="h-16 w-16 shrink-0 rounded-lg border border-line object-cover"
                  alt={selectedIp.name}
                />
              ) : (
                <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-lg border border-dashed border-line text-ink-3">
                  <UserRound className="h-5 w-5 opacity-50" />
                </div>
              )}
              <div className="min-w-0">
                <div className="text-xs font-medium text-ink">将生成 {total} 张单幅插画</div>
                <div className="mt-0.5 text-[11px] text-ink-3">
                  主生图模型：{imageModel || '未配置'} · 画面主角：{selectedIp?.name || '未选择'}
                </div>
                <div className="mt-0.5 text-[11px] text-ink-3">
                  图上文案：《{plan.imageSeriesTitle}》 + 每段短句
                </div>
                {!ipReady && (
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-warn">
                    先在 IP 库冻结并选择一个 vN 原型。
                    <Button variant="ghost" size="xs" onClick={() => reverseStore.openIpLibrary()}>选择 IP</Button>
                  </div>
                )}
              </div>
            </div>
            <label className="flex items-center gap-2 text-[11px] text-ink-2">
              <input
                type="checkbox"
                checked={sampleFirst}
                onChange={(event) => setSampleFirst(event.target.checked)}
                className="h-3.5 w-3.5"
              />
              先生成 1 张样张，确认后再批量
            </label>
          </div>

          <label className="mt-3 flex items-start gap-2 rounded-lg border border-line bg-panel/50 px-2.5 py-2 text-[11px] text-ink-2">
            <input
              type="checkbox"
              checked={useIpReference}
              onChange={(event) => reverseStore.setUseIpReference(event.target.checked)}
              className="mt-0.5 h-3.5 w-3.5"
            />
            <span>
              使用 IP 原型锚点作参考图
              <span className="block text-[10px] leading-relaxed text-ink-3">
                通过 /images/edits 继承已冻结 vN 的脸型、发型、服装和配色；关闭后只用文字描述锁定角色。
              </span>
            </span>
          </label>

          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Field label="尺寸">
              <Select value={project!.params.size} options={SIZE_OPTIONS} onChange={(size) => reverseStore.updateParams({ ...project!.params, size })} />
            </Field>
            <Field label="质量">
              <Select value={project!.params.quality} options={QUALITY_OPTIONS} onChange={(quality) => reverseStore.updateParams({ ...project!.params, quality })} />
            </Field>
            <Field label="背景">
              <Select value={project!.params.background} options={BACKGROUND_OPTIONS} onChange={(background) => reverseStore.updateParams({ ...project!.params, background })} />
            </Field>
            <Field label="格式">
              <Select value={project!.params.output_format} options={FORMAT_OPTIONS} onChange={(output_format) => reverseStore.updateParams({ ...project!.params, output_format })} />
            </Field>
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] text-ink-3">
              会调用主生图端点，产生 {sampleFirst ? 1 : total} 次请求。
            </span>
            <Button
              variant="primary"
              size="sm"
              disabled={!canGenerate}
              title={
                !ipReady
                  ? '先选择一个已冻结的 IP 原型'
                  : visualsStale
                    ? '画面方案已过期'
                    : busy
                      ? '正在生成文案，请稍候'
                      : undefined
              }
              onClick={() => void reverseStore.generateGroupImages(sampleFirst ? 'sample' : 'all')}
            >
              <Sparkles className="h-3.5 w-3.5" /> {sampleFirst ? '生成 1 张样张' : `生成全部 ${total} 张`}
            </Button>
          </div>
        </div>
      )}

      {hasAnyTask && onlySample && (
        <div className="mt-3 rounded-lg border border-accent/30 bg-accent-soft/40 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-[11px] leading-relaxed text-ink-2">
              {sampleDone
                ? '样张已生成，确认 IP 长相和段落内容后继续生成剩余图片。'
                : sampleTask?.status === 'failed'
                  ? '样张生成失败，可重新生成。'
                  : '正在生成样张…'}
            </div>
            <div className="flex gap-2">
              {sampleDone && (
                <Button variant="primary" size="sm" disabled={!canGenerate} onClick={() => void reverseStore.generateGroupImages('remaining')}>
                  <Sparkles className="h-3.5 w-3.5" /> 继续生成剩余 {total - 1} 张
                </Button>
              )}
              <Button
                variant="ghost"
                size="sm"
                disabled={sampleTask?.status === 'running' || !canGenerate}
                onClick={() => sampleSection && reverseStore.regenerateGroupSection(sampleSection.id)}
              >
                <RefreshCw className="h-3.5 w-3.5" /> 重新生成样张
              </Button>
            </div>
          </div>
          {sampleTask?.status === 'running' && <ProgressBar value={averageProgress(sampleTask.imageIds, main.images)} />}
        </div>
      )}

      <div className="mt-3 grid gap-3 md:grid-cols-2 2xl:grid-cols-3">
        {sections.map((section, index) => (
          <GroupSectionCard
            key={section.id}
            section={section}
            index={index}
            ipName={selectedIp?.name}
            canRegenerate={canGenerate}
            onPreview={() => openSectionPreview(index)}
          />
        ))}
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
        <div className="flex flex-wrap gap-2">
          <Button variant="ghost" size="xs" disabled={generatedCount === 0} onClick={() => void downloadAll()}>
            <Download className="h-3 w-3" /> 下载全部图片
          </Button>
          <Button variant="ghost" size="xs" onClick={exportPlan}>
            <Download className="h-3 w-3" /> 导出方案 Markdown
          </Button>
          <Button variant="ghost" size="xs" disabled={!selectedIp} onClick={() => void copyPromptPack()}>
            <Copy className="h-3 w-3" /> 复制全部 Prompt
          </Button>
          <Button variant="ghost" size="xs" onClick={() => store.setWorkspace('image')}>
            在历史中查看
          </Button>
        </div>
        <span className="text-[11px] text-ink-3">
          已生成 {generatedCount}/{total}
          {failedCount ? ` · ${failedCount} 张需重试` : ''}
        </span>
      </div>
    </section>
  )
}

function averageProgress(imageIds: string[] | undefined, images: Record<string, { status: string; progress: number }>): number {
  if (!imageIds?.length) return 0
  const done = imageIds.filter((id) => images[id])
  if (done.length === 0) return 0
  return Math.round(done.reduce((sum, id) => sum + (images[id].status === 'done' ? 100 : images[id].progress), 0) / done.length)
}

function GroupSectionCard({
  section,
  index,
  ipName,
  canRegenerate,
  onPreview,
}: {
  section: ReverseArticleSection
  index: number
  ipName?: string
  canRegenerate: boolean
  onPreview: () => void
}) {
  const main = useStore()
  const task = section.taskId ? main.tasks[section.taskId] : undefined
  const status = taskLabel(task?.status)
  const images = task?.imageIds.map((id) => main.images[id]).filter(Boolean) ?? []
  const thumb = images.find((image) => image.thumbBlob)
  const progress = averageProgress(task?.imageIds, main.images)
  const imageHint = section.imageHint.trim() || section.imagePrompt.trim()

  const download = async () => {
    const imageId = task?.imageIds?.[0]
    if (!imageId) return
    const full = await store.getFullImage(imageId)
    if (full?.blob) {
      downloadBlobAs(full.blob, `group-${String(index + 1).padStart(2, '0')}.${full.mime?.split('/')[1] ?? 'png'}`)
    }
  }

  return (
    <article className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-line bg-subtle/20">
      <div className="flex items-start justify-between gap-2 border-b border-line p-2.5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-ink-3">#{index + 1}</span>
            <Badge tone={status.tone}>{status.text}</Badge>
            {ipName && <Badge tone="muted">IP：{ipName}</Badge>}
          </div>
          <div className="mt-1 truncate text-[11px] font-medium text-ink-2">{section.title || `第 ${index + 1} 段`}</div>
        </div>
        <Button
          variant="ghost"
          size="xs"
          disabled={task?.status === 'running' || !canRegenerate}
          title={!canRegenerate ? '先完成画面方案并选择 IP' : '重新生成这一张'}
          onClick={() => reverseStore.regenerateGroupSection(section.id)}
        >
          <RefreshCw className="h-3 w-3" /> 重生成
        </Button>
      </div>
      <div className="flex flex-1 flex-col gap-2 p-2.5">
        <p className="line-clamp-1 text-[11px] font-medium text-ink-2">图上文案：{section.imageText || '（空）'}</p>
        <p className="line-clamp-3 text-[11px] leading-relaxed text-ink-3">{imageHint}</p>
        {thumb ? (
          <button
            onClick={onPreview}
            className="h-24 w-full overflow-hidden rounded-lg border border-line cursor-zoom-in"
          >
            <AsyncImage blob={thumb.thumbBlob} className="h-full w-full object-cover" alt={`第 ${index + 1} 段组图`} />
          </button>
        ) : (
          <div className="flex h-24 items-center justify-center rounded-lg border border-dashed border-line text-ink-3">
            {task?.status === 'running' ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImageIcon className="h-4 w-4 opacity-40" />}
          </div>
        )}
        {task?.status === 'running' && <ProgressBar value={progress} />}
        <div className="mt-auto flex items-center justify-between gap-2 text-[10px] text-ink-3">
          <span>{section.taskId ? (task ? `任务 ${section.taskId.slice(-6)}` : '任务已删除') : '未生成'}</span>
          <div className="flex gap-1">
            {images.length > 0 && (
              <Button variant="ghost" size="xs" onClick={onPreview}>查看</Button>
            )}
            <Button variant="ghost" size="xs" disabled={!images.length} onClick={() => void download()}>
              <Download className="h-3 w-3" /> 下载
            </Button>
          </div>
        </div>
      </div>
    </article>
  )
}
