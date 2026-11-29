/**
 * ADHD 卡片工作区：正文 → 行动卡 → 可选无字插画 → 导出。
 *
 * 版式规则来自 i-have-adhd：下一步行动在前、一步一卡、具体时间、
 * 最多 5 条要点、完成标志可见、每页重述进度。
 */
import { useEffect, useState } from 'react'
import {
  Download,
  Eye,
  ImagePlus,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react'
import { illustrationStore, useIllustrationStore } from '../../store/illustrationStore'
import { useStore } from '../../store/store'
import { shotTaskStatus } from '../../lib/illustration/project'
import { ADHD_LAYOUT } from '../../lib/illustration/render/layout'
import { buildAdhdCardOps } from '../../lib/illustration/render/ops'
import { CanvasPreview } from './CanvasPreview'
import { Badge, Button, Select } from '../ui'
import type { AdhdCard } from '../../lib/types'

const CARD_COUNTS = [3, 5, 8, 10]
const MAX_BULLETS = 5

export function AdhdWorkspace() {
  const {
    projects,
    activeProjectId,
    comicGenerating,
    comicRendering,
    comicError,
  } = useIllustrationStore()
  const { demo } = useStore()
  const project = activeProjectId ? projects[activeProjectId] : undefined
  const deck = project?.adhd
  const [cardCount, setCardCount] = useState('5')

  if (!project) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center text-ink-3">
        <Sparkles className="h-9 w-9 opacity-40" />
        <p className="max-w-md text-[11px] leading-relaxed">
          ADHD 卡片挂在正文配图项目下：先在左侧新建项目，再粘贴正文或目标。
        </p>
        <Button
          variant="primary"
          size="sm"
          onClick={() => {
            illustrationStore.createProject()
            illustrationStore.setContentMode('adhd')
          }}
        >
          新建配图项目
        </Button>
      </div>
    )
  }

  const cards = deck?.cards ?? []

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-4 p-4">
      <section className="rounded-xl border border-line bg-panel p-3.5">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold text-ink">正文 / 目标</span>
          <div className="flex items-center gap-1.5">
            <span className="text-[10px] text-ink-3">卡片数</span>
            <Select
              value={cardCount}
              options={CARD_COUNTS.map((value) => ({ value: String(value), label: `${value} 张` }))}
              onChange={setCardCount}
              size="sm"
            />
          </div>
        </div>
        <textarea
          value={project.article}
          onChange={(event) => illustrationStore.updateArticle(project.id, event.target.value)}
          placeholder="粘贴一段长文、一个教程，或写下你想推进的目标。"
          className="h-32 w-full resize-y rounded-lg border border-line bg-bg px-3 py-2 text-[12px] leading-relaxed"
        />
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          <span className="text-[10px] text-ink-3">
            {project.article.trim().length} 字 · 第一张卡会是「现在就能开始」的动作
          </span>
          <Button
            size="sm"
            variant="primary"
            disabled={demo || comicGenerating}
            onClick={() => void illustrationStore.generateAdhdScript(Number(cardCount))}
          >
            {comicGenerating ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" />
            )}
            拆成行动卡
          </Button>
        </div>
        {comicError && <div className="mt-2 text-[11px] text-danger">{comicError}</div>}
      </section>

      {cards.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line px-4 py-10 text-center text-xs text-ink-3">
          还没有行动卡。粘贴正文后点「拆成行动卡」，或手动加一张。
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {cards.map((card, index) => (
            <AdhdCardEditor
              key={card.id}
              card={card}
              index={index}
              total={cards.length}
              demo={demo}
            />
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-panel px-3 py-2.5">
        <Button size="sm" variant="ghost" onClick={() => illustrationStore.addAdhdCard()}>
          <Plus className="h-3.5 w-3.5" /> 手动加一张
        </Button>
        <Button
          size="sm"
          disabled={demo || comicRendering || cards.length === 0}
          onClick={() => void illustrationStore.exportAdhdPackage()}
        >
          {comicRendering ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Download className="h-3.5 w-3.5" />
          )}
          导出 ZIP
        </Button>
      </div>
    </div>
  )
}

function AdhdCardEditor({
  card,
  index,
  total,
  demo,
}: {
  card: AdhdCard
  index: number
  total: number
  demo: boolean
}) {
  const { tasks } = useStore()
  const [previewOpen, setPreviewOpen] = useState(false)
  const [previewUrl, setPreviewUrl] = useState('')
  const [previewBusy, setPreviewBusy] = useState(false)
  const [previewError, setPreviewError] = useState('')

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl)
    }
  }, [previewUrl])

  const task = card.taskId ? tasks[card.taskId] : undefined
  const imageStatus = shotTaskStatus(card, task)
  const imageBusy = imageStatus === 'running'
  const hasImage = imageStatus === 'done'
  const actionTooLong = Array.from(card.action.trim()).length > 16
  const bullets = card.bullets.join('\n')

  const ops = buildAdhdCardOps(card, { index: index + 1, total })

  const updateBullets = (value: string) => {
    const lines = value
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .slice(0, MAX_BULLETS)
    illustrationStore.updateAdhdCard(card.id, { bullets: lines })
  }

  const showPreview = async () => {
    setPreviewBusy(true)
    setPreviewError('')
    try {
      const blob = await illustrationStore.renderAdhdCardBlob(card.id)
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
          <span className="text-xs font-semibold text-ink">{card.action || '未命名行动'}</span>
          {actionTooLong && <Badge tone="warn">标题超过 16 字</Badge>}
          {hasImage && <Badge tone="muted">已配插画</Badge>}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            size="xs"
            variant="ghost"
            disabled={previewBusy}
            onClick={() => void showPreview()}
          >
            {previewBusy ? <Loader2 className="h-3 w-3 animate-spin" /> : <Eye className="h-3 w-3" />}
            成品预览
          </Button>
          <Button
            size="xs"
            variant="ghost"
            disabled={demo || imageBusy || !card.visual?.trim()}
            onClick={() => void illustrationStore.generateAdhdCardImage(card.id)}
          >
            {imageBusy ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : (
              <ImagePlus className="h-3 w-3" />
            )}
            {hasImage ? '重生成插画' : '生成插画'}
          </Button>
          <button
            type="button"
            title="删除这张卡"
            onClick={() => illustrationStore.removeAdhdCard(card.id)}
            className="flex h-7 w-7 items-center justify-center rounded-md text-ink-3 hover:bg-danger-soft hover:text-danger cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_200px]">
        <div className="flex flex-col gap-2">
          <label className="flex flex-col gap-1">
            <span className="text-[10px] text-ink-3">下一步行动（动词开头，≤ 16 字）</span>
            <input
              value={card.action}
              onChange={(event) => illustrationStore.updateAdhdCard(card.id, { action: event.target.value })}
              placeholder="打开终端，装依赖"
              className="h-8 rounded-lg border border-line bg-bg px-2 text-[12px]"
            />
          </label>

          <div className="grid gap-2 sm:grid-cols-2">
            <label className="flex flex-col gap-1">
              <span className="text-[10px] text-ink-3">具体时间（带数字）</span>
              <input
                value={card.timeEstimate}
                onChange={(event) =>
                  illustrationStore.updateAdhdCard(card.id, { timeEstimate: event.target.value })
                }
                placeholder="约 15 分钟"
                className="h-8 rounded-lg border border-line bg-bg px-2 text-[12px]"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[10px] text-ink-3">完成后能看到什么（≤ 20 字）</span>
              <input
                value={card.done}
                onChange={(event) => illustrationStore.updateAdhdCard(card.id, { done: event.target.value })}
                placeholder="本地能打开页面"
                className="h-8 rounded-lg border border-line bg-bg px-2 text-[12px]"
              />
            </label>
          </div>

          <label className="flex flex-col gap-1">
            <span className="text-[10px] text-ink-3">
              要点（每行一条，最多 {MAX_BULLETS} 条）
            </span>
            <textarea
              value={bullets}
              onChange={(event) => updateBullets(event.target.value)}
              placeholder={'打开终端\n运行 npm ci'}
              className="h-24 resize-y rounded-lg border border-line bg-bg px-2 py-1.5 text-[12px] leading-relaxed"
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-[10px] text-ink-3">可选插画描述（只写画面，不写文字）</span>
            <input
              value={card.visual ?? ''}
              onChange={(event) => illustrationStore.updateAdhdCard(card.id, { visual: event.target.value })}
              placeholder="一个人坐在桌前，对着一堆线缆发愁"
              className="h-8 rounded-lg border border-line bg-bg px-2 text-[12px]"
            />
          </label>
          {previewError && <div className="text-[11px] text-danger">{previewError}</div>}
        </div>

        <div className="flex flex-col items-center gap-1.5">
          <CanvasPreview
            ops={ops}
            width={ADHD_LAYOUT.width}
            height={ADHD_LAYOUT.height}
            scale={0.17}
            label={`第 ${index + 1} 步预览`}
          />
          <span className="text-[10px] text-ink-3">
            {card.bullets.length} 条要点 · {hasImage ? '含插画' : '纯排版'}
          </span>
        </div>
      </div>

      {previewOpen && previewUrl && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-6">
          <div className="relative max-h-full max-w-3xl">
            <button
              type="button"
              onClick={() => setPreviewOpen(false)}
              className="absolute -right-2 -top-2 flex h-8 w-8 items-center justify-center rounded-full bg-panel text-ink shadow cursor-pointer"
              title="关闭"
            >
              <X className="h-4 w-4" />
            </button>
            <img
              src={previewUrl}
              alt={`第 ${index + 1} 步成品预览`}
              className="max-h-[80vh] rounded-lg bg-white shadow-2xl"
            />
          </div>
        </div>
      )}
    </div>
  )
}
