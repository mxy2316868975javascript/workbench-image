/** 第 3 步：单张生成。默认逐张生成全部；样张是可选开关。 */
import { useEffect, useState } from 'react'
import {
  Download,
  Eye,
  ImageOff,
  Loader2,
  RefreshCw,
  Sparkles,
  UserRound,
  Wand2,
  X,
} from 'lucide-react'
import { illustrationStore, useIllustrationStore } from '../../store/illustrationStore'
import { store, useStore } from '../../store/store'
import { AsyncImage } from '../viewer'
import { Badge, Button, Field, ProgressBar, Select } from '../ui'
import {
  buildNoTextShotPrompt,
  buildShotPrompt,
  buildShotFilename,
  shotWarnings,
} from '../../lib/illustration/prompt'
import { isShotStale, shotTaskStatus } from '../../lib/illustration/project'
import { downloadBlobAs } from '../../lib/image-utils'
import type { IllustrationProject, IllustrationShot, ImageRecord, TaskRecord } from '../../lib/types'

export function GenerateStep() {
  const { activeProjectId, projects, ipLibrary, composing, actionError } = useIllustrationStore()
  const { tasks, images, settings } = useStore()
  const project = activeProjectId ? projects[activeProjectId] : undefined
  const [sampleFirst, setSampleFirst] = useState(false)

  useEffect(() => {
    void illustrationStore.refreshIpLibrary()
  }, [])

  if (!project) return null
  const noText = project.template === 'single-caption-v1'

  const doneShots = project.shots.filter(
    (shot) => shotTaskStatus(shot, shot.taskId ? tasks[shot.taskId] : undefined) === 'done',
  )
  const doneIds = doneShots.map((shot) => shot.id)
  const runningCount = project.shots.filter(
    (shot) => shotTaskStatus(shot, shot.taskId ? tasks[shot.taskId] : undefined) === 'running',
  ).length
  const remainingCount = project.shots.filter((shot) => {
    const status = shotTaskStatus(shot, shot.taskId ? tasks[shot.taskId] : undefined)
    return status === 'planned' || status === 'failed' || status === 'cancelled' || status === 'missing'
  }).length

  const openPreview = (shotId: string) => {
    const index = doneIds.indexOf(shotId)
    if (index >= 0) illustrationStore.openLightbox(doneIds, index)
  }

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-3 p-4">
      <div className="rounded-xl border border-line bg-panel p-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="text-xs font-semibold text-ink">第 3 步 · 单张生成</div>
            <p className="mt-1 text-[11px] leading-relaxed text-ink-3">
              {noText
                ? '每张 shot 单独生成；AI 只画无字线稿，标题、核心观点和标注由母版排版层绘制。'
                : '每张 shot 单独生成，不拼图。Prompt 逐字使用小黑模板；构图先用隐喻方法发明。'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="success">已完成 {doneShots.length}/{project.shots.length}</Badge>
            {runningCount > 0 && <Badge tone="accent">运行中 {runningCount}</Badge>}
          </div>
        </div>

        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="rounded-lg border border-line bg-subtle/30 p-2.5">
            <div className="text-[11px] font-medium text-ink-2">IP</div>
            <div className="mt-2 flex rounded-lg border border-line p-0.5">
              {(
                [
                  { mode: 'xiaohei' as const, label: '小黑（默认）' },
                  { mode: 'custom' as const, label: '原创 IP（高级）' },
                ]
              ).map((item) => (
                <button
                  key={item.mode}
                  type="button"
                  onClick={() => illustrationStore.setIpMode(item.mode)}
                  className={`flex h-8 flex-1 items-center justify-center rounded-md text-[11px] transition-colors ${
                    project.ip.mode === item.mode
                      ? 'bg-accent-soft text-accent'
                      : 'text-ink-3 hover:text-ink'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
            {project.ip.mode === 'custom' && (
              <div className="mt-2 flex flex-col gap-2">
                {!project.ip.templateId && (
                  <div className="rounded-lg bg-warn-soft px-2 py-1.5 text-[10px] leading-relaxed text-warn">
                    非小黑 skill 原生流程：只替换 IP 段，风格 DNA、颜色、约束与 QA 判定项不变。
                  </div>
                )}
                <Select
                  value={project.ip.id ?? ''}
                  options={ipLibrary.map((ip) => ({
                    value: ip.id,
                    label: `${ip.name} · ${ip.specVersion}${ip.templateId ? ' · 模板' : ip.legacy ? ' · 旧版' : ''}`,
                  }))}
                  onChange={(value) => illustrationStore.selectIp(value)}
                />
                {project.ip.templateId && (
                  <div className="rounded-lg bg-accent-soft px-2 py-1.5 text-[10px] leading-relaxed text-accent">
                    内置模板会替换视觉 DNA：角色、服装、配色比例和画风由模板锁定，只换场景与动作。
                  </div>
                )}
                <div className="flex items-center gap-2">
                  {project.ip.sheetBlob ? (
                    <AsyncImage
                      blob={project.ip.sheetBlob}
                      alt={project.ip.name}
                      className="h-12 w-12 rounded-md border border-line object-cover"
                    />
                  ) : (
                    <div className="flex h-12 w-12 items-center justify-center rounded-md border border-dashed border-line text-ink-3">
                      <UserRound className="h-4 w-4 opacity-50" />
                    </div>
                  )}
                  <label className="flex items-center gap-1.5 text-[11px] text-ink-2">
                    <input
                      type="checkbox"
                      checked={project.useIpReference}
                      onChange={(event) => illustrationStore.setUseIpReference(event.target.checked)}
                      className="accent-[var(--accent)]"
                    />
                    用设定表作参考图
                  </label>
                </div>
              </div>
            )}
          </div>

          <div className="rounded-lg border border-line bg-subtle/30 p-2.5">
            <div className="text-[11px] font-medium text-ink-2">输出与质检</div>
            <div className="mt-2 space-y-1.5 text-[11px] leading-relaxed text-ink-3">
              <div>
                {noText
                  ? 'AI 插画：16:9；成品页：1600×900，标题/核心观点/标注固定在底部文案区。'
                  : '画幅：16:9。端点生成 1536×1024 后纯白补边到 1820×1024，不裁剪内容。'}
              </div>
              <div>生图模型：{settings.model || '未配置（去生图设置）'}</div>
            </div>
            <label className="mt-2 flex items-center gap-1.5 text-[11px] text-ink-2">
              <input
                type="checkbox"
                checked={project.autoQa}
                onChange={(event) => illustrationStore.setAutoQa(event.target.checked)}
                className="accent-[var(--accent)]"
              />
              生成完成后自动质检（每张 1 次视觉调用）
            </label>
          </div>
        </div>

        {actionError && (
          <div className="mt-3 rounded-lg bg-danger-soft px-2.5 py-2 text-[11px] leading-relaxed text-danger">
            {actionError}
          </div>
        )}

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1.5 text-[11px] text-ink-2">
            <input
              type="checkbox"
              checked={sampleFirst}
              onChange={(event) => setSampleFirst(event.target.checked)}
              className="accent-[var(--accent)]"
            />
            先生成 1 张样张（可选）
          </label>
          <Button
            variant="primary"
            size="sm"
            disabled={project.shots.length === 0}
            onClick={() =>
              sampleFirst && project.shots[0]
                ? void illustrationStore.generateShots('single', project.shots[0].id)
                : void illustrationStore.generateShots('all')
            }
          >
            <Sparkles className="h-3.5 w-3.5" />
            {sampleFirst ? '生成样张' : `生成全部（${project.shots.length}）`}
          </Button>
          <Button
            size="sm"
            disabled={remainingCount === 0}
            onClick={() => void illustrationStore.generateShots('remaining')}
          >
            生成剩余（{remainingCount}）
          </Button>
          {runningCount > 0 && (
            <Button size="sm" variant="ghost" onClick={() => illustrationStore.cancelAll()}>
              <X className="h-3.5 w-3.5" /> 取消运行中
            </Button>
          )}
        </div>
      </div>

      {project.shots.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line px-4 py-12 text-center text-xs text-ink-3">
          还没有配图策略。先回第 1 步生成 shot list。
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {project.shots.map((shot, index) => (
            <ShotTile
              key={shot.id}
              project={project}
              shot={shot}
              index={index}
              task={shot.taskId ? tasks[shot.taskId] : undefined}
              image={(() => {
                const task = shot.taskId ? tasks[shot.taskId] : undefined
                const imageId = task?.imageIds[0]
                return imageId ? images[imageId] : undefined
              })()}
              composing={!!composing[shot.id]}
              onPreview={() => openPreview(shot.id)}
              doneIds={doneIds}
            />
          ))}
        </div>
      )}
    </div>
  )
}

function ShotTile({
  project,
  shot,
  index,
  task,
  image,
  composing,
  onPreview,
  doneIds,
}: {
  project: IllustrationProject
  shot: IllustrationShot
  index: number
  task?: TaskRecord
  image?: ImageRecord
  composing: boolean
  onPreview: () => void
  doneIds: string[]
}) {
  const status = shotTaskStatus(shot, task)
  const imageId = task?.imageIds[0]
  const busy = status === 'running'
  const warnings = shotWarnings({
    theme: shot.theme,
    structure: shot.structure,
    coreIdea: shot.coreIdea,
    characterAction: shot.characterAction,
    composition: shot.composition ?? '',
    elements: shot.elements,
    labels: shot.labels,
  })
  const noText = shot.template === 'caption-v1' || project.template === 'single-caption-v1'
  // 无字模板不再要求模型画标注，labels 只由排版层使用。
  const visibleWarnings = noText ? warnings.filter((warning) => warning.field !== 'labels') : warnings
  const [showRendered, setShowRendered] = useState(false)
  const [renderedBlob, setRenderedBlob] = useState<Blob>()
  const [rendering, setRendering] = useState(false)
  const [renderError, setRenderError] = useState<string>()

  useEffect(() => {
    setRenderedBlob(undefined)
    setShowRendered(false)
    setRenderError(undefined)
  }, [shot.taskId, shot.updatedAt])

  const previewRendered = async () => {
    if (renderedBlob) {
      if (status === 'done' && image) setShowRendered((value) => !value)
      else setShowRendered(true)
      return
    }
    setRendering(true)
    setRenderError(undefined)
    try {
      const blob = await illustrationStore.renderShot(shot.id)
      setRenderedBlob(blob)
      setShowRendered(true)
    } catch (err) {
      setRenderError(err instanceof Error ? err.message : String(err))
    } finally {
      setRendering(false)
    }
  }

  let promptPreview: string
  let promptReady = false
  try {
    const fields = {
      theme: shot.theme,
      structure: shot.structure,
      coreIdea: shot.coreIdea,
      characterAction: shot.characterAction,
      composition: shot.composition ?? '',
      elements: shot.elements,
      labels: shot.labels,
    }
    promptPreview = noText
      ? buildNoTextShotPrompt(fields, project.ip)
      : buildShotPrompt(fields, project.ip)
    promptReady = true
  } catch (err) {
    promptPreview = err instanceof Error ? err.message : String(err)
  }

  const download = async () => {
    if (!imageId) return
    const full = await store.getFullImage(imageId)
    if (full?.blob) {
      downloadBlobAs(full.blob, buildShotFilename(index, shot.theme || '未命名'))
    }
  }

  return (
    <div className="flex flex-col overflow-hidden rounded-xl border border-line bg-panel">
      <button
        type="button"
        onClick={() => status === 'done' && onPreview()}
        className={`relative aspect-[16/9] w-full bg-subtle ${status === 'done' ? 'cursor-zoom-in' : 'cursor-default'}`}
      >
        {showRendered && renderedBlob ? (
          <AsyncImage
            blob={renderedBlob}
            alt={`${shot.theme} 排版成品`}
            className="h-full w-full bg-white object-contain"
          />
        ) : status === 'done' && image ? (
          <AsyncImage
            blob={image.thumbBlob ?? image.blob}
            alt={shot.theme}
            className="h-full w-full object-cover"
          />
        ) : null}
        {!showRendered &&
          status !== 'done' &&
          (busy ? (
            <div className="shimmer absolute inset-0 flex flex-col items-center justify-center gap-2 text-accent">
              <Loader2 className="h-6 w-6 animate-spin" />
              <span className="text-xs">{image?.progress ?? 0}%</span>
              {image && (
                <div className="w-2/3">
                  <ProgressBar value={image.progress} />
                </div>
              )}
            </div>
          ) : (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 text-ink-3">
              <ImageOff className="h-5 w-5" />
              <span className="text-[11px]">
                {status === 'failed' ? '生成失败，可重试' : status === 'missing' ? '历史图片已删除' : '尚未生成'}
              </span>
            </div>
          ))}
        <span className="absolute left-2 top-2 flex h-6 w-6 items-center justify-center rounded-full bg-black/55 text-[11px] font-semibold text-white">
          {index + 1}
        </span>
        {status === 'done' && (
          <span className="absolute right-2 top-2 rounded-md bg-black/55 px-1.5 py-0.5 text-[10px] text-white">
            {image?.width && image?.height ? `${image.width}×${image.height}` : '16:9'}
          </span>
        )}
        {status !== 'running' && (
          <span
            role="button"
            tabIndex={0}
            onClick={(event) => {
              event.stopPropagation()
              void previewRendered()
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault()
                event.stopPropagation()
                void previewRendered()
              }
            }}
            className="absolute bottom-2 left-2 flex cursor-pointer items-center gap-1 rounded-md bg-black/55 px-1.5 py-0.5 text-[10px] text-white"
          >
            {rendering ? <Loader2 className="h-3 w-3 animate-spin" /> : <Wand2 className="h-3 w-3" />}
            {rendering ? '排版中' : showRendered && status === 'done' && image ? '看原图' : '看版式'}
          </span>
        )}
        {renderError && (
          <span className="absolute right-2 bottom-2 max-w-[70%] truncate rounded-md bg-black/65 px-1.5 py-0.5 text-[10px] text-white">
            {renderError}
          </span>
        )}
      </button>

      <div className="flex min-h-0 flex-1 flex-col gap-2 p-2.5">
        <div className="flex flex-wrap items-center gap-1">
          <Badge tone="muted">{shot.structure}</Badge>
          {shot.composition ? <Badge tone="success">有构图</Badge> : <Badge tone="warn">待构图</Badge>}
          {shot.qa && <Badge tone={shot.qa.verdict === 'pass' ? 'success' : 'warn'}>QA {shot.qa.verdict}</Badge>}
          {isShotStale(shot) && <Badge tone="warn">内容已改</Badge>}
        </div>
        <div className="truncate text-xs font-medium text-ink">{shot.theme || '未命名'}</div>
        <div className="text-[11px] leading-relaxed text-ink-3">{shot.coreIdea || '（缺核心意思）'}</div>

        {visibleWarnings.length > 0 && (
          <div className="space-y-1">
            {visibleWarnings.slice(0, 3).map((warning) => (
              <div key={warning.message} className="text-[10px] leading-relaxed text-warn">
                · {warning.message}
              </div>
            ))}
          </div>
        )}

        <details className="rounded-lg border border-line bg-subtle/20 px-2 py-1.5">
          <summary className="cursor-pointer text-[10px] font-medium text-ink-3">构图与最终 Prompt</summary>
          <div className="mt-2 space-y-2">
            <Field label="构图（可编辑）" hint="第 3 步生成">
              <textarea
                value={shot.composition ?? ''}
                onChange={(event) =>
                  illustrationStore.updateShot(shot.id, { composition: event.target.value })
                }
                placeholder="点下方「发明构图」，或自己写：小黑在哪里、做什么、主要物件、信息如何流动"
                className="min-h-20 w-full resize-y p-2 text-[11px] leading-relaxed"
              />
            </Field>
            <pre className="max-h-52 overflow-auto whitespace-pre-wrap break-words rounded-md bg-bg p-2 text-[10px] leading-relaxed text-ink-2">
              {promptPreview}
            </pre>
          </div>
        </details>

        <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-1">
          {busy ? (
            <Button size="xs" onClick={() => illustrationStore.cancelShot(shot.id)}>
              <X className="h-3 w-3" /> 取消
            </Button>
          ) : (
            <Button size="xs" disabled={!promptReady} onClick={() => void illustrationStore.generateShot(shot.id)}>
              {status === 'done' ? <RefreshCw className="h-3 w-3" /> : <Sparkles className="h-3 w-3" />}
              {status === 'done' ? '重生成' : status === 'failed' ? '重试' : '生成'}
            </Button>
          )}
          <Button
            size="xs"
            disabled={composing}
            onClick={() => void illustrationStore.composeShot(shot.id)}
          >
            {composing ? <Loader2 className="h-3 w-3 animate-spin" /> : <Wand2 className="h-3 w-3" />}
            {shot.composition ? '重新构图' : '发明构图'}
          </Button>
          {status === 'done' && (
            <>
              <Button size="xs" onClick={() => void download()}>
                <Download className="h-3 w-3" /> 下载
              </Button>
              <Button size="xs" variant="ghost" onClick={onPreview}>
                <Eye className="h-3 w-3" /> 查看
              </Button>
            </>
          )}
          {doneIds.length > 1 && <span className="ml-auto text-[10px] text-ink-3">{doneIds.length} 张可看</span>}
        </div>
      </div>
    </div>
  )
}
