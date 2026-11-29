/**
 * 古风双格大字工作区：4-10 页、每页上下两格、顶部粗黑大字。
 * 脚本、单格生成、角色参考、成品预览与导出都在这里。
 */
import { useEffect, useState } from 'react'
import {
  Copy,
  Download,
  Eye,
  Loader2,
  Plus,
  RefreshCw,
  Sparkles,
  WandSparkles,
  X,
} from 'lucide-react'
import { illustrationStore, useIllustrationStore } from '../../store/illustrationStore'
import { store, useStore } from '../../store/store'
import { shotTaskStatus } from '../../lib/illustration/project'
import {
  CLASSIC_MAX_CHARS,
  CLASSIC_MODE_LABELS,
  CLASSIC_TONE_LABELS,
} from '../../lib/comic/classic-script'
import type { ClassicCopyMode, ClassicTone, ComicPage } from '../../lib/types'
import type { ComicSlot } from '../../lib/illustration/render/scene'
import { AsyncImage } from '../viewer'
import { Badge, Button, Field, Modal, Select } from '../ui'

const PAGE_COUNTS = [4, 6, 8, 10]

export function ClassicWorkspace() {
  const {
    activeProjectId,
    projects,
    comicGenerating,
    comicError,
    comicRendering,
    classicRewriting,
  } = useIllustrationStore()
  const project = activeProjectId ? projects[activeProjectId] : undefined
  const classic = project?.classic
  const pages = classic?.pages ?? []
  const copySource = classic?.copySource ?? 'imitate'
  const copyMode = classic?.copyMode ?? 'mixed'
  const tone = classic?.tone ?? 'wry'
  const [pageCount, setPageCount] = useState(pages.length || 6)
  const [copied, setCopied] = useState(false)
  const [figuresText, setFiguresText] = useState((classic?.figures ?? []).join('、'))
  const [tagsText, setTagsText] = useState((classic?.publish?.tags ?? []).join(' '))

  // 从小红书导入的项目，自动把笔记正文放进参考文案
  useEffect(() => {
    if (!project?.classic || project.classic.referenceCopy?.trim()) return
    const caption = project.source?.caption?.trim()
    if (caption) illustrationStore.updateClassicConfig({ referenceCopy: caption })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project?.id])

  useEffect(() => {
    setFiguresText((classic?.figures ?? []).join('、'))
  }, [classic?.figures])

  useEffect(() => {
    setTagsText((classic?.publish?.tags ?? []).join(' '))
  }, [classic?.publish?.tags])

  if (!project) {
    return (
      <div className="mx-auto flex w-full max-w-3xl flex-col items-center gap-3 p-8 text-center">
        <div className="text-sm font-medium text-ink">先新建一个配图项目</div>
        <p className="max-w-md text-[11px] leading-relaxed text-ink-3">
          古风双格挂在正文配图项目下：先在左侧新建项目，再切回「古风双格」写脚本。
        </p>
        <Button
          variant="primary"
          size="sm"
          onClick={() => {
            illustrationStore.createProject()
            // createProject 会重置模式，建完立刻切回古风双格
            illustrationStore.setContentMode('classic')
          }}
        >
          新建配图项目
        </Button>
      </div>
    )
  }

  const copyPublish = async () => {
    const publish = classic?.publish
    if (!publish) return
    const text = [publish.title, '', publish.body, '', publish.tags.join(' ')].join('\n')
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      /* 剪贴板不可用时忽略 */
    }
  }

  const commitTags = () => {
    const tags = tagsText
      .split(/[\s,，]+/)
      .map((item) => item.trim())
      .filter(Boolean)
      .map((item) => (item.startsWith('#') ? item : `#${item}`))
      .slice(0, 8)
    illustrationStore.updateClassicPublish({ tags })
  }

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-3 p-3">
      <div className="rounded-xl border border-line bg-panel p-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-ink">古风双格大字</div>
            <p className="mt-1 text-[11px] leading-relaxed text-ink-3">
              3:4 竖版、上下两格满幅、每格顶部一句粗黑大字。默认仿写链接句式，也可以保留你的原文只做拆分；
              同一个圆脸女孩跨页换装，服装和场景可按文章切换现代或古风，第 1 页上格作为其余格子的角色参考。
            </p>
          </div>
          <Badge tone={pages.length > 0 ? 'accent' : 'muted'}>{pages.length} 页</Badge>
        </div>

        <div className="mt-3">
          <Field label="原文案 / 文章" hint="用来提炼选题和情绪，不会直接画进图里">
            <textarea
              value={project.article}
              onChange={(event) => illustrationStore.updateArticle(project.id, event.target.value)}
              placeholder="粘贴一篇小红书正文、文章或几句情绪笔记…"
              className="min-h-24 w-full resize-y p-2.5 text-[12px] leading-relaxed"
            />
          </Field>
        </div>

        <details className="mt-3 rounded-lg border border-line bg-subtle/20 px-3 py-2">
          <summary className="cursor-pointer text-[11px] font-medium text-ink-2">
            文案设置 · {copySource === 'extract' ? '保留原文' : CLASSIC_MODE_LABELS[copyMode]}
          </summary>
          <div className="mt-3 flex flex-col gap-3">
            <div>
              <div className="text-[11px] font-medium text-ink-2">文案来源</div>
              <div className="mt-1 flex flex-wrap gap-1.5">
                {[
                  { value: 'imitate' as const, label: '仿写链接句式' },
                  { value: 'extract' as const, label: '保留我的原文' },
                ].map((item) => (
                  <button
                    key={item.value}
                    type="button"
                    onClick={() => illustrationStore.updateClassicConfig({ copySource: item.value })}
                    className={`flex h-7 items-center rounded-lg border px-2.5 text-[11px] transition-colors cursor-pointer ${
                      copySource === item.value
                        ? 'border-accent bg-accent-soft text-accent'
                        : 'border-line text-ink-3 hover:text-ink'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            {copySource === 'imitate' ? (
              <>
                <div className="grid gap-2 sm:grid-cols-2">
                  <Field label="句式">
                    <Select
                      value={copyMode}
                      options={(
                        Object.keys(CLASSIC_MODE_LABELS) as ClassicCopyMode[]
                      ).map((value) => ({ value, label: CLASSIC_MODE_LABELS[value] }))}
                      onChange={(value) =>
                        illustrationStore.updateClassicConfig({ copyMode: value as ClassicCopyMode })
                      }
                      size="sm"
                    />
                  </Field>
                  <Field label="口吻">
                    <Select
                      value={tone}
                      options={(Object.keys(CLASSIC_TONE_LABELS) as ClassicTone[]).map((value) => ({
                        value,
                        label: CLASSIC_TONE_LABELS[value],
                      }))}
                      onChange={(value) =>
                        illustrationStore.updateClassicConfig({ tone: value as ClassicTone })
                      }
                      size="sm"
                    />
                  </Field>
                </div>
                <Field label="指定人物（可选）" hint="用「、」或逗号分隔；留空则由脚本从人物池里选">
                  <input
                    value={figuresText}
                    onChange={(event) => setFiguresText(event.target.value)}
                    onBlur={() => {
                      const figures = figuresText
                        .split(/[、,，\s]+/)
                        .map((item) => item.trim())
                        .filter(Boolean)
                        .slice(0, 12)
                      illustrationStore.updateClassicConfig({ figures })
                    }}
                    placeholder="例如：韩信、苏秦"
                    className="p-2.5 text-[12px]"
                  />
                </Field>
                <Field
                  label="参考文案（可选）"
                  hint="贴链接里的句子；只学句式、节奏和口吻，不照抄内容"
                >
                  <textarea
                    value={classic?.referenceCopy ?? ''}
                    onChange={(event) =>
                      illustrationStore.updateClassicConfig({ referenceCopy: event.target.value })
                    }
                    placeholder="例如：司马懿大运未到的时候 / 也只能在家装病…"
                    className="min-h-20 w-full resize-y p-2.5 text-[11px] leading-relaxed"
                  />
                </Field>
              </>
            ) : (
              <p className="rounded-lg bg-panel/60 px-2.5 py-2 text-[11px] leading-relaxed text-ink-3">
                保留原文模式会按标点和逗号把文字拆成上下句，一个字不改；页数只作为上限，模型只负责画面。
              </p>
            )}

            {/* 场景年代两种文案来源都要用：现代文案不再强制古装 */}
            <div className="max-w-xs">
              <Field label="场景年代" hint="现代文案选「现代」，人物脸和画风不变">
                <Select
                  value={classic?.sceneEra ?? 'auto'}
                  options={[
                    { value: 'auto', label: '自动' },
                    { value: 'modern', label: '现代' },
                    { value: 'ancient', label: '古风' },
                  ]}
                  onChange={(value) =>
                    illustrationStore.updateClassicConfig({
                      sceneEra: value as 'auto' | 'modern' | 'ancient',
                    })
                  }
                  size="sm"
                />
              </Field>
            </div>
          </div>
        </details>

        <div className="mt-3 flex flex-wrap items-end gap-2">
          <Field label="页数">
            <Select
              value={String(pageCount)}
              options={PAGE_COUNTS.map((count) => ({ value: String(count), label: `${count} 页` }))}
              onChange={(value) => setPageCount(Number(value))}
              size="sm"
            />
          </Field>
          <Button
            size="sm"
            variant={pages.length === 0 ? 'primary' : 'default'}
            disabled={comicGenerating}
            onClick={() => void illustrationStore.generateClassicScript(pageCount)}
          >
            {comicGenerating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
            {copySource === 'extract'
              ? '拆分原文并配画面'
              : pages.length > 0
                ? '重新写脚本'
                : '写脚本'}
          </Button>
          <Button
            size="sm"
            variant="primary"
            disabled={pages.length === 0 || comicGenerating}
            onClick={() => void illustrationStore.generateClassicCells('all')}
          >
            <WandSparkles className="h-3.5 w-3.5" /> 生成全部插画
          </Button>
          <Button
            size="sm"
            disabled={pages.length === 0 || comicGenerating}
            onClick={() => void illustrationStore.generateClassicCells('remaining')}
          >
            <RefreshCw className="h-3.5 w-3.5" /> 生成剩余
          </Button>
          <Button
            size="sm"
            disabled={pages.length === 0 || comicRendering}
            onClick={() => void illustrationStore.exportClassicPackage()}
          >
            {comicRendering ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
            导出 ZIP
          </Button>
          <Button size="sm" variant="ghost" onClick={() => illustrationStore.addClassicPage()}>
            <Plus className="h-3.5 w-3.5" /> 添加一页
          </Button>
        </div>

        {comicError && (
          <div className="mt-2 rounded-lg bg-danger-soft px-2.5 py-2 text-[11px] leading-relaxed text-danger">
            {comicError}
          </div>
        )}
      </div>

      {pages.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line px-4 py-12 text-center text-xs text-ink-3">
          还没有脚本。先在上方选页数并点「写脚本」，会生成两种句式的页面和发布文案。
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {pages.map((page, index) => (
            <ClassicPageCard
              key={page.id}
              page={page}
              index={index}
              extract={copySource === 'extract'}
              rewriting={!!classicRewriting[page.id]}
            />
          ))}
        </div>
      )}

      {classic?.publish && (
        <div className="rounded-xl border border-line bg-panel p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-semibold text-ink">发布文案（可编辑）</div>
            <Button size="xs" variant="ghost" onClick={() => void copyPublish()}>
              <Copy className="h-3 w-3" /> {copied ? '已复制' : '复制文案'}
            </Button>
          </div>
          <div className="mt-2 flex flex-col gap-2">
            <Field label="标题">
              <input
                value={classic.publish.title}
                onChange={(event) =>
                  illustrationStore.updateClassicPublish({ title: event.target.value })
                }
                className="p-2 text-[12px]"
              />
            </Field>
            <Field label="正文">
              <textarea
                value={classic.publish.body}
                onChange={(event) =>
                  illustrationStore.updateClassicPublish({ body: event.target.value })
                }
                className="min-h-24 w-full resize-y p-2 text-[11px] leading-relaxed"
              />
            </Field>
            <Field label="标签" hint="空格或逗号分隔；没有 # 会自动补">
              <input
                value={tagsText}
                onChange={(event) => setTagsText(event.target.value)}
                onBlur={commitTags}
                className="p-2 text-[11px]"
              />
            </Field>
          </div>
        </div>
      )}
    </div>
  )
}

function ClassicPageCard({
  page,
  index,
  extract,
  rewriting,
}: {
  page: ComicPage
  index: number
  extract: boolean
  rewriting: boolean
}) {
  const { tasks } = useStore()
  const [previewOpen, setPreviewOpen] = useState(false)
  const [previewUrl, setPreviewUrl] = useState('')
  const [previewBusy, setPreviewBusy] = useState(false)
  const [previewError, setPreviewError] = useState('')
  const [instruction, setInstruction] = useState('')
  const stale = [page.top, page.bottom].some(
    (cell) => !!cell.taskId && cell.updatedAt > (cell.generatedAt ?? 0),
  )
  const mode = page.top.captionMode
  const source = page.top.source?.trim()

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl)
    }
  }, [previewUrl])

  const showPreview = async () => {
    setPreviewBusy(true)
    setPreviewError('')
    try {
      const blob = await illustrationStore.renderClassicPageBlob(page.id)
      setPreviewUrl((current) => {
        if (current) URL.revokeObjectURL(current)
        return URL.createObjectURL(blob)
      })
      setPreviewOpen(true)
    } catch (err) {
      setPreviewError(err instanceof Error ? err.message : String(err))
    } finally {
      setPreviewBusy(false)
    }
  }

  return (
    <div className="rounded-xl border border-line bg-panel p-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-accent-soft text-[11px] font-medium text-accent">
            {index + 1}
          </span>
          <span className="text-xs font-semibold text-ink">
            {page.top.line || '未命名'} / {page.bottom.line || '未命名'}
          </span>
          {mode && <Badge tone="muted">{mode === 'contrast' ? '古今对照' : '诗句拆句'}</Badge>}
          {stale && <Badge tone="warn">画面已改，建议重新生成</Badge>}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {source && <span className="text-[10px] text-ink-3">出处：{source}</span>}
          <Button size="xs" variant="ghost" disabled={previewBusy} onClick={() => void showPreview()}>
            {previewBusy ? <Loader2 className="h-3 w-3 animate-spin" /> : <Eye className="h-3 w-3" />}
            成品预览
          </Button>
        </div>
      </div>

      <div className="mb-2 flex flex-wrap items-center gap-1.5">
        <input
          value={instruction}
          onChange={(event) => setInstruction(event.target.value)}
          placeholder={extract ? '可选：这页画面想怎么换' : '可选：换韩信、更自嘲、换一个场景'}
          className="h-8 min-w-0 flex-1 rounded-lg border border-line bg-bg px-2 text-[11px]"
        />
        <Button
          size="xs"
          disabled={rewriting}
          onClick={() => void illustrationStore.rewriteClassicPage(page.id, instruction.trim() || undefined)}
        >
          {rewriting ? <Loader2 className="h-3 w-3 animate-spin" /> : <RefreshCw className="h-3 w-3" />}
          {extract ? '换一版画面' : '重写这一页'}
        </Button>
      </div>

      <div className="grid gap-3 lg:grid-cols-[340px_1fr]">
        <ClassicPagePreview page={page} tasks={tasks} />

        <div className="flex flex-col gap-2">
          <ClassicCellEditor page={page} slot="top" />
          <ClassicCellEditor page={page} slot="bottom" />
        </div>
      </div>

      {previewError && (
        <div className="mt-2 rounded-lg bg-warn-soft px-2.5 py-2 text-[11px] text-warn">{previewError}</div>
      )}

      <Modal open={previewOpen} onClose={() => setPreviewOpen(false)} title={`第 ${index + 1} 页 · 成品预览`} width="max-w-3xl">
        {previewUrl ? (
          <div className="p-3">
            <img src={previewUrl} alt={`第 ${index + 1} 页成品`} className="mx-auto max-h-[72vh] w-auto rounded-lg border border-line" />
          </div>
        ) : null}
      </Modal>
    </div>
  )
}

function ClassicPagePreview({
  page,
  tasks,
}: {
  page: ComicPage
  tasks: ReturnType<typeof useStore>['tasks']
}) {
  const { images } = useStore()
  return (
    <div className="relative aspect-[3/4] w-full overflow-hidden rounded-xl border border-line bg-subtle">
      {(['top', 'bottom'] as const).map((slot) => {
        const cell = page[slot]
        const task = cell.taskId ? tasks[cell.taskId] : undefined
        const imageId = task?.imageIds[0]
        const image = imageId ? images[imageId] : undefined
        return (
          <div key={slot} className="relative h-1/2 w-full overflow-hidden">
            {image ? (
              <AsyncImage blob={image.thumbBlob ?? image.blob} alt={cell.line} className="h-full w-full object-cover" />
            ) : (
              <div className="flex h-full items-center justify-center bg-[#F3EDE3] text-[10px] text-ink-3">
                {task?.status === 'running' ? '生成中…' : '未生成'}
              </div>
            )}
            <div className="pointer-events-none absolute inset-x-2 top-1.5 text-center text-[15px] font-extrabold leading-tight text-[#111] [text-shadow:0_1px_3px_rgba(255,255,255,0.75)]">
              {cell.line}
            </div>
            {slot === 'bottom' && <div className="absolute inset-x-0 top-0 h-px bg-black/10" />}
          </div>
        )
      })}
    </div>
  )
}

function ClassicCellEditor({ page, slot }: { page: ComicPage; slot: ComicSlot }) {
  const { tasks } = useStore()
  const cell = page[slot]
  const task = cell.taskId ? tasks[cell.taskId] : undefined
  const status = shotTaskStatus({ taskId: cell.taskId }, task)
  const running = status === 'running'
  const tone =
    status === 'done' ? 'success' : running ? 'accent' : status === 'failed' ? 'danger' : 'muted'
  const label =
    status === 'done'
      ? '已生成'
      : running
        ? '生成中'
        : status === 'failed'
          ? '失败'
          : status === 'cancelled'
            ? '已取消'
            : '待生成'

  return (
    <div className="rounded-lg border border-line bg-subtle/20 p-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-[11px] font-medium text-ink-2">{slot === 'top' ? '上格' : '下格'}</span>
          <Badge tone={tone}>{label}</Badge>
        </div>
        <div className="flex gap-1">
          {running ? (
            <Button
              size="xs"
              variant="ghost"
              onClick={() => {
                if (cell.taskId) store.cancelTask(cell.taskId)
              }}
            >
              <X className="h-3 w-3" /> 取消
            </Button>
          ) : (
            <Button
              size="xs"
              variant={cell.taskId ? 'ghost' : 'default'}
              disabled={!cell.visual.trim()}
              onClick={() => void illustrationStore.generateClassicCell(page.id, slot)}
            >
              <WandSparkles className="h-3 w-3" /> {cell.taskId ? '重新生成' : '生成'}
            </Button>
          )}
        </div>
      </div>

      <div className="mt-2 flex flex-col gap-2">
        <Field label="顶部大字" hint={`${Array.from(cell.line).length}/${CLASSIC_MAX_CHARS} 字`}>
          <input
            value={cell.line}
            maxLength={CLASSIC_MAX_CHARS}
            onChange={(event) =>
              illustrationStore.updateClassicCell(page.id, slot, { line: event.target.value })
            }
            className="p-2 text-[12px]"
          />
        </Field>
        <Field label="无字画面" hint="同一个圆脸女孩的动作、服装、场景；不要写文字">
          <textarea
            value={cell.visual}
            onChange={(event) =>
              illustrationStore.updateClassicCell(page.id, slot, { visual: event.target.value })
            }
            className="min-h-20 w-full resize-y p-2 text-[11px] leading-relaxed"
          />
        </Field>
      </div>
    </div>
  )
}
