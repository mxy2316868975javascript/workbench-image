import { Maximize2, Play, Square, UserPlus } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useStore } from 'zustand'
import { useImageViewer, type ViewerImage } from '@/components/image-viewer'
import { Badge, type BadgeTone, Button, Textarea } from '@/components/ui'
import { cn } from '@/lib/cn'
import {
  buildCastPanelPrompt,
  type ComicCandidateCount,
  type ComicCastMember,
  type ComicPanelDraft,
  type ComicQuality,
  type ContentLanguage,
} from '@/lib/comic'
import { addGeneration, appendGenerationImage, listGenerationsByTarget, updateGeneration } from '@/lib/db/history'
import { requestPersistentStorage } from '@/lib/db/storage'
import type { GenerationRecord } from '@/lib/db/types'
import { ENDPOINTS, isEndpointConfigured } from '@/lib/endpoints'
import { messageOf } from '@/lib/errors'
import type { GenerationOptions } from '@/lib/generation/types'
import { blobToDataUrl, isDataUrl } from '@/lib/image-data'
import { type ImageRequest, imageToDataUrl, streamImage } from '@/lib/openai'
import { IMAGE_CONNECT_TIMEOUT_MS, IMAGE_IDLE_TIMEOUT_MS } from '@/lib/openai/timeouts'
import { useAppStore } from '@/store/appStore'
import { candidateSession, getSlot, type PanelSlot } from '../candidateSession'
import { createPanelFeed } from '../generatePanel'
import { persistComicImage } from '../persistCandidate'
import { useComicImage } from '../useComicImage'
import { InpaintDialog } from './InpaintDialog'

interface PanelCardProps {
  projectId: string
  pageId: string
  panel: ComicPanelDraft
  panelIndex: PanelSlot
  cast: ComicCastMember[]
  style: string
  imageOptions: GenerationOptions
  quality: ComicQuality
  candidateCount: ComicCandidateCount
  contentLanguage: ContentLanguage
  onPanelChange: (patch: Partial<ComicPanelDraft>) => void
  onSetReference: (dataUrl: string) => void
  /** 草稿保存失败时暂停生成，避免继续写入无法落盘的内容。 */
  storageBlocked?: boolean
}

const HISTORY_LIMIT = 50

const STATUS_LABELS = {
  idle: { label: '待生图', tone: 'muted' },
  streaming: { label: '生成中', tone: 'accent' },
  done: { label: '已出图', tone: 'success' },
  error: { label: '失败', tone: 'danger' },
  aborted: { label: '已停止', tone: 'warn' },
} as const satisfies Record<string, { label: string; tone: BadgeTone }>

function HistoryThumb({ imageId, onTrial }: { imageId: string; onTrial: (url: string) => void }) {
  const url = useComicImage(imageId)
  if (!url) return null
  return (
    <button
      type="button"
      onClick={() => onTrial(url)}
      className="h-14 w-14 overflow-hidden rounded-lg border border-line hover:border-accent"
      title="用这张试排"
    >
      <img src={url} alt="" className="h-full w-full object-cover" />
    </button>
  )
}

export function PanelCard({
  projectId,
  pageId,
  panel,
  panelIndex,
  cast,
  style,
  imageOptions,
  quality,
  candidateCount,
  contentLanguage,
  onPanelChange,
  onSetReference,
  storageBlocked = false,
}: PanelCardProps) {
  const configured = isEndpointConfigured(ENDPOINTS.image)
  const viewer = useImageViewer()
  const pageKey = `${projectId}:${pageId}`
  const selectedUrl = useComicImage(panel.selectedImageId)
  const selectedImage = selectedUrl ?? panel.selectedImage
  const slot = useStore(candidateSession, (state) => getSlot(state, pageKey, panelIndex))
  const session = candidateSession.getState()
  const [history, setHistory] = useState<GenerationRecord[]>([])
  const [inpaint, setInpaint] = useState<{ url: string } | null>(null)

  // biome-ignore lint/correctness/useExhaustiveDependencies: 生成状态变化后重新读历史。
  useEffect(() => {
    let active = true
    void listGenerationsByTarget(`${pageId}:${panelIndex}`, HISTORY_LIMIT)
      .then((rows) => {
        if (active) setHistory(rows)
      })
      .catch((error) => console.warn('[漫画] 读取生成历史失败', error))
    return () => {
      active = false
    }
  }, [pageId, panelIndex, slot.status])
  const candidates =
    selectedImage && !slot.candidates.includes(selectedImage) ? [...slot.candidates, selectedImage] : slot.candidates
  const isStreaming = slot.status === 'streaming'
  const statusMeta =
    slot.status === 'idle' && selectedImage ? { label: '已确认', tone: 'success' as const } : STATUS_LABELS[slot.status]
  const castForPanel = panel.castIds.length > 0 ? cast.filter((member) => panel.castIds.includes(member.id)) : cast
  const activeCastIds = panel.castIds.length > 0 ? panel.castIds : cast.map((member) => member.id)
  const prompt =
    panel.promptOverride?.trim() ||
    buildCastPanelPrompt(castForPanel, style, panel.scene, {
      caption: panel.title,
      action: panel.action,
      expression: panel.expression,
      shot: panel.shot,
      composition: panel.composition,
      props: panel.props,
      negativePrompt: imageOptions.negativePrompt,
      language: contentLanguage,
    })

  const handleGenerate = async () => {
    const scene = panel.scene.trim()
    if (!scene || !configured || storageBlocked) return
    void requestPersistentStorage()
    const feed = await createPanelFeed({
      projectId,
      pageId,
      panel,
      slot: panelIndex,
      cast,
      style,
      imageOptions,
      quality,
      candidateCount,
      language: contentLanguage,
    })
    void session.generate(pageKey, panelIndex, feed).then((result) => {
      if (!result.started) useAppStore.getState().pushToast('error', '请先完成正在生成或试排的画格，再生成新候选。')
    })
  }

  const handleInpaintApply = async (maskDataUrl: string, prompt: string) => {
    if (!inpaint) return
    if (ENDPOINTS.image.refMode !== 'edits') {
      throw new Error('当前中转不支持蒙版：把 VITE_IMAGE_REF_MODE 设为 edits 后再试')
    }

    let base = inpaint.url
    if (!base.startsWith('data:')) {
      const response = await fetch(base)
      if (!response.ok) throw new Error('底图读取失败，可能是临时地址已过期')
      base = await blobToDataUrl(await response.blob())
    }

    const request: ImageRequest = {
      model: ENDPOINTS.image.model,
      prompt,
      n: 1,
      size: '1536x1024',
      quality,
      outputFormat: 'png',
      partialImages: 0,
      referenceImages: [{ dataUrl: base, name: 'inpaint-base.png' }],
      mask: { dataUrl: maskDataUrl, name: 'mask.png' },
      referenceMode: 'edits',
      inputFidelity: 'high',
      negativePrompt: imageOptions.negativePrompt.trim() || undefined,
    }

    const historyId = crypto.randomUUID()
    const startedAt = Date.now()
    const historyImageIds: string[] = []
    const updateHistory = async (patch: Parameters<typeof updateGeneration>[1]) => {
      try {
        await updateGeneration(historyId, patch)
      } catch (error) {
        console.warn('[comic] 局部重绘历史更新失败', error)
      }
    }
    try {
      await addGeneration({
        id: historyId,
        projectId,
        characterId: null,
        surface: 'comic',
        targetId: `${pageId}:${panelIndex}`,
        prompt,
        negativePrompt: imageOptions.negativePrompt,
        seed: null,
        params: {
          pageId,
          slot: panelIndex,
          mode: 'inpaint',
          baseImageId: session.getImageId(pageKey, panelIndex, inpaint.url),
          size: '1536x1024',
          quality,
          model: ENDPOINTS.image.model,
          refMode: 'edits',
          outputFormat: 'png',
        },
        status: 'running',
        imageIds: [],
        score: null,
        error: null,
        createdAt: startedAt,
        elapsedMs: null,
      })
    } catch (error) {
      console.warn('[comic] 局部重绘历史创建失败', error)
    }

    const feed = async function* (signal: AbortSignal) {
      const events = streamImage({ baseUrl: ENDPOINTS.image.baseUrl, apiKey: '' }, request, {
        signal,
        connectTimeoutMs: IMAGE_CONNECT_TIMEOUT_MS,
        idleTimeoutMs: IMAGE_IDLE_TIMEOUT_MS,
        logLabel: `第 ${panelIndex + 1} 格局部重绘`,
      })
      try {
        for await (const event of events) {
          if (event.type === 'done') continue
          const url = imageToDataUrl(event.image)
          if (!url) continue
          if (event.type === 'partial') {
            yield { partial: url }
            continue
          }
          const saved = await persistComicImage({
            projectId,
            pageId,
            slot: panelIndex,
            kind: 'candidate',
            source: url,
            prompt,
            negativePrompt: imageOptions.negativePrompt,
          })
          if (saved.ok) {
            historyImageIds.push(saved.record.id)
            await updateHistory({ imageIds: [...historyImageIds] })
          }
          yield saved.ok ? { url, imageId: saved.record.id } : { url, saveError: saved.message, historyId }
        }
        await updateHistory({
          status: signal.aborted ? 'aborted' : 'done',
          imageIds: [...historyImageIds],
          elapsedMs: Date.now() - startedAt,
        })
      } catch (error) {
        await updateHistory({
          status: signal.aborted ? 'aborted' : 'error',
          imageIds: [...historyImageIds],
          error: messageOf(error),
          elapsedMs: Date.now() - startedAt,
        })
        throw error
      }
    }

    const started = await session.generate(pageKey, panelIndex, feed)
    if (!started) {
      await updateHistory({
        status: 'error',
        error: '这一格正在生成或试排，局部重绘未开始',
        elapsedMs: Date.now() - startedAt,
      })
      throw new Error('这一格正在生成，稍后再试')
    }
  }

  const latestPartial = slot.partial
  const unsavedEntries = Object.entries(slot.unsaved)
  const [retrying, setRetrying] = useState(false)

  const retrySave = async () => {
    if (retrying || unsavedEntries.length === 0) return
    setRetrying(true)
    try {
      for (const [url, failure] of unsavedEntries) {
        const saved = await persistComicImage({
          projectId,
          pageId,
          slot: panelIndex,
          kind: 'candidate',
          source: url,
          prompt,
          negativePrompt: imageOptions.negativePrompt,
        })
        if (saved.ok) {
          candidateSession.getState().registerImage(pageKey, panelIndex, url, saved.record.id)
          if (failure.historyId) void appendGenerationImage(failure.historyId, saved.record.id)
        } else {
          useAppStore.getState().pushToast('error', saved.message)
        }
      }
    } finally {
      setRetrying(false)
    }
  }

  const openCandidates = (index: number) => {
    const images: ViewerImage[] = candidates.map((url, candidateIndex) => ({
      id: `panel-${pageId}-${panelIndex}-candidate-${candidateIndex}`,
      src: url,
      title: `第 ${panelIndex + 1} 格候选 ${candidateIndex + 1}`,
      alt: `第 ${panelIndex + 1} 格候选 ${candidateIndex + 1}`,
      downloadName: `第${panelIndex + 1}格-候选${candidateIndex + 1}`,
    }))

    viewer.open(images, index, {
      actions: [
        {
          id: 'set-reference',
          label: '设为角色参考',
          icon: <UserPlus className="h-4 w-4" aria-hidden="true" />,
          isDisabled: (image) => typeof image.src !== 'string' || !isDataUrl(image.src),
          onSelect: (image) => {
            if (typeof image.src !== 'string' || !isDataUrl(image.src)) return
            onSetReference(image.src)
            viewer.close()
          },
        },
      ],
    })
  }

  return (
    <section className="space-y-3.5 rounded-2xl border border-line bg-panel p-4">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-subtle font-mono text-xs font-semibold text-ink">
            {panelIndex + 1}
          </span>
          <h2 className="text-sm font-semibold text-ink">{panelIndex === 0 ? '上格画面' : '下格画面'}</h2>
          <Badge tone={statusMeta.tone}>{statusMeta.label}</Badge>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px] text-ink-3">
          <span>出场角色</span>
          {cast.length === 0 ? (
            <span className="text-warn">未设置角色</span>
          ) : (
            cast.map((member) => {
              const checked = activeCastIds.includes(member.id)
              return (
                <label key={member.id} className="flex cursor-pointer items-center gap-1 text-ink-2">
                  <input
                    type="checkbox"
                    className="h-3.5 w-3.5"
                    checked={checked}
                    disabled={isStreaming}
                    onChange={() => {
                      const next = checked
                        ? activeCastIds.filter((id) => id !== member.id)
                        : [...activeCastIds, member.id]
                      onPanelChange({ castIds: next })
                    }}
                  />
                  {member.name}
                </label>
              )
            })
          )}
        </div>
      </header>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-ink-2">叠字标题</span>
          <span className="text-[11px] text-ink-3">
            用 <code className="font-mono text-accent">[[词]]</code> 标琥珀色
          </span>
        </div>
        <Textarea
          className="min-h-14 text-sm leading-6"
          value={panel.title}
          onChange={(event) => onPanelChange({ title: event.target.value })}
          placeholder="他会想给你[[买衣服]]"
          aria-label={`第 ${panelIndex + 1} 格标题`}
        />
      </div>

      <div className="space-y-1.5">
        <span className="text-xs font-medium text-ink-2">画面描述</span>
        <Textarea
          className="min-h-20 text-xs leading-5"
          value={panel.scene}
          onChange={(event) => onPanelChange({ scene: event.target.value })}
          placeholder="主体 + 动作 + 横构图，顶部留白，无文字气泡"
          aria-label={`第 ${panelIndex + 1} 格画面描述`}
        />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="primary"
          className="min-h-11"
          onClick={handleGenerate}
          loading={isStreaming}
          disabled={!panel.scene.trim() || !configured || isStreaming || storageBlocked}
          leftIcon={<Play className="h-3.5 w-3.5" />}
        >
          {isStreaming ? '生成中…' : candidates.length > 0 ? '再来一批' : '生成画面'}
        </Button>
        {isStreaming ? (
          <Button
            className="min-h-11"
            variant="secondary"
            onClick={() => session.stop(pageKey, panelIndex)}
            leftIcon={<Square className="h-3.5 w-3.5" />}
          >
            停止
          </Button>
        ) : null}
        {!configured ? <span className="text-xs text-warn">需在 .env 配置图片端点</span> : null}
      </div>

      {slot.error ? (
        <p className="rounded-xl border border-danger/35 bg-danger-soft px-3 py-2 text-xs text-danger">{slot.error}</p>
      ) : null}

      {unsavedEntries.length > 0 ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-warn/35 bg-warn-soft px-3 py-2 text-xs text-warn"
        >
          <span>
            {unsavedEntries.length} 张候选未存本机：{unsavedEntries[0]?.[1].message}
          </span>
          <Button
            size="sm"
            variant="secondary"
            className="min-h-11"
            loading={retrying}
            onClick={() => void retrySave()}
          >
            重试保存
          </Button>
        </div>
      ) : null}

      {isStreaming && latestPartial ? (
        <button
          type="button"
          onClick={() =>
            viewer.open(
              [
                {
                  id: `panel-${panelIndex}-partial`,
                  src: latestPartial,
                  title: `第 ${panelIndex + 1} 格生成预览`,
                  alt: '生成中的分片预览',
                  downloadName: `第${panelIndex + 1}格-分片`,
                },
              ],
              0,
            )
          }
          className="block w-full cursor-zoom-in overflow-hidden rounded-xl border border-accent/40"
        >
          <img src={latestPartial} alt="生成中的分片预览" className="w-full object-cover" />
        </button>
      ) : null}

      {candidates.length > 0 ? (
        <div className="space-y-2 pt-1">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-2">
            <span>候选图 · {candidates.length} 张</span>
            {slot.trial ? (
              <Button
                size="sm"
                variant="ghost"
                className="min-h-11 text-accent"
                onClick={() => document.getElementById(`comic-proof-${pageKey}`)?.focus()}
              >
                到画布确认
              </Button>
            ) : null}
          </div>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,9rem),1fr))] gap-2.5">
            {candidates.map((url, index) => {
              const selected = selectedImage === url
              const trial = slot.trial === url
              const label = trial ? '试排中' : selected ? '已确认' : '在画布上试排'
              return (
                <div key={url} className="min-w-0 space-y-1">
                  <button
                    type="button"
                    disabled={selected || trial}
                    onClick={() => session.preview(pageKey, panelIndex, url)}
                    className={cn(
                      'block min-h-11 w-full overflow-hidden rounded-xl border text-xs transition-colors',
                      trial
                        ? 'border-accent ring-2 ring-accent/40'
                        : 'border-line enabled:cursor-pointer enabled:hover:border-ink-3',
                    )}
                    aria-label={`候选 ${index + 1}：${label}`}
                  >
                    <img src={url} alt="" className="aspect-[3/2] w-full object-cover" draggable={false} />
                    <span className="flex flex-wrap items-center justify-between gap-1 px-2 py-2">
                      <span>候选 {index + 1}</span>
                      <span className={trial || selected ? 'text-accent' : 'text-ink-2'}>{label}</span>
                    </span>
                  </button>
                  <div className="flex flex-wrap gap-1">
                    <Button
                      size="sm"
                      variant="ghost"
                      className="min-h-11 min-w-11"
                      aria-label={`放大候选 ${index + 1}`}
                      onClick={() => openCandidates(index)}
                      leftIcon={<Maximize2 className="h-3.5 w-3.5" />}
                    >
                      放大
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="min-h-11 min-w-11"
                      disabled={storageBlocked}
                      onClick={() => setInpaint({ url })}
                      aria-label={`局部重绘候选 ${index + 1}`}
                    >
                      局部重绘
                    </Button>
                    {isDataUrl(url) ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="min-h-11 min-w-11"
                        onClick={() => onSetReference(url)}
                        aria-label={`将候选 ${index + 1} 设为角色参考`}
                      >
                        设为参考
                      </Button>
                    ) : null}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      ) : null}

      {history.length > 0 ? (
        <details className="rounded-xl border border-line bg-bg/40 px-3 py-2">
          <summary className="min-h-11 cursor-pointer content-center text-xs text-ink-3 hover:text-ink-2">
            生成历史 · {history.length}
          </summary>
          <div className="mt-2 space-y-2">
            {history.map((entry) => (
              <div key={entry.id} className="space-y-1 rounded-lg border border-line bg-panel p-2">
                <div className="flex flex-wrap items-center justify-between gap-1 text-[10px] text-ink-3">
                  <span>
                    {new Date(entry.createdAt).toLocaleString()} · {entry.status}
                  </span>
                  {entry.score !== null ? <span>一致性 {entry.score}</span> : null}
                </div>
                <p className="line-clamp-2 text-[10px] leading-4 text-ink-2">{entry.prompt}</p>
                {entry.imageIds.length > 0 ? (
                  <div className="flex flex-wrap gap-1">
                    {entry.imageIds.map((imageId) => (
                      <HistoryThumb
                        key={imageId}
                        imageId={imageId}
                        onTrial={(url) => session.previewImage(pageKey, panelIndex, url, imageId)}
                      />
                    ))}
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        </details>
      ) : null}

      <details className="rounded-xl border border-line bg-bg/40 px-3 py-2">
        <summary className="min-h-11 cursor-pointer content-center text-xs text-ink-3 hover:text-ink-2">
          完整提示词（可选覆盖）
          {panel.promptOverride ? <span className="ml-2 text-warn">已覆盖</span> : null}
        </summary>
        <Textarea
          className="mt-2 min-h-32 font-mono text-[11px] leading-5"
          value={panel.promptOverride ?? ''}
          onChange={(event) => onPanelChange({ promptOverride: event.target.value || null })}
          placeholder={prompt || '填写画面描述后自动拼接'}
          disabled={isStreaming}
          aria-label={`第 ${panelIndex + 1} 格完整提示词`}
        />
        <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
          <span className="text-[10px] text-ink-3">留空使用模板；模板包含项目画风、出场角色和固定要求。</span>
          {panel.promptOverride ? (
            <Button size="sm" variant="ghost" onClick={() => onPanelChange({ promptOverride: null })}>
              恢复模板
            </Button>
          ) : null}
        </div>
      </details>

      <InpaintDialog
        open={Boolean(inpaint)}
        src={inpaint?.url ?? null}
        title={`第 ${panelIndex + 1} 格`}
        onClose={() => setInpaint(null)}
        onApply={handleInpaintApply}
      />
    </section>
  )
}
