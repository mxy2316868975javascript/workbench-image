import { Maximize2, Play, Square, UserPlus } from 'lucide-react'
import { useStore } from 'zustand'
import { useImageViewer, type ViewerImage } from '@/components/image-viewer'
import { Badge, type BadgeTone, Button, Textarea } from '@/components/ui'
import { cn } from '@/lib/cn'
import {
  buildPanelPrompt,
  type ComicCandidateCount,
  type ComicCharacter,
  type ComicPanelDraft,
  type ComicQuality,
} from '@/lib/comic'
import { ENDPOINTS, isEndpointConfigured } from '@/lib/endpoints'
import { isDataUrl } from '@/lib/image-data'
import { type ImageRequest, imageToDataUrl, streamImage } from '@/lib/openai'
import { useAppStore } from '@/store/appStore'
import { candidateSession, getSlot, type PanelSlot } from '../candidateSession'

interface PanelCardProps {
  pageId: string
  panel: ComicPanelDraft
  panelIndex: PanelSlot
  character: ComicCharacter
  quality: ComicQuality
  candidateCount: ComicCandidateCount
  onPanelChange: (patch: Partial<ComicPanelDraft>) => void
  onSetReference: (dataUrl: string) => void
}

const STATUS_LABELS = {
  idle: { label: '待生图', tone: 'muted' },
  streaming: { label: '生成中', tone: 'accent' },
  done: { label: '已出图', tone: 'success' },
  error: { label: '失败', tone: 'danger' },
  aborted: { label: '已停止', tone: 'warn' },
} as const satisfies Record<string, { label: string; tone: BadgeTone }>

export function PanelCard({
  pageId,
  panel,
  panelIndex,
  character,
  quality,
  candidateCount,
  onPanelChange,
  onSetReference,
}: PanelCardProps) {
  const configured = isEndpointConfigured(ENDPOINTS.image)
  const viewer = useImageViewer()
  const slot = useStore(candidateSession, (state) => getSlot(state, pageId, panelIndex))
  const session = candidateSession.getState()
  const candidates =
    panel.selectedImage && !slot.candidates.includes(panel.selectedImage)
      ? [...slot.candidates, panel.selectedImage]
      : slot.candidates
  const isStreaming = slot.status === 'streaming'
  const statusMeta =
    slot.status === 'idle' && panel.selectedImage
      ? { label: '已确认', tone: 'success' as const }
      : STATUS_LABELS[slot.status]
  const prompt = buildPanelPrompt(character, panel.scene)

  const handleGenerate = () => {
    const scene = panel.scene.trim()
    if (!scene || !configured) return

    const reference = panel.useReference ? character.referenceDataUrl : null
    const request: ImageRequest = {
      model: ENDPOINTS.image.model,
      prompt: prompt,
      n: candidateCount,
      size: '1536x1024',
      quality,
      outputFormat: 'png',
      partialImages: 0,
      referenceImages: reference ? [{ dataUrl: reference, name: 'character-reference.jpg' }] : undefined,
      referenceMode: ENDPOINTS.image.refMode,
      inputFidelity: reference && ENDPOINTS.image.refMode === 'edits' ? 'high' : undefined,
    }

    void session
      .generate(pageId, panelIndex, async function* (signal) {
        const events = streamImage({ baseUrl: ENDPOINTS.image.baseUrl, apiKey: '' }, request, {
          signal,
          connectTimeoutMs: 120_000,
          idleTimeoutMs: 120_000,
          logLabel: `第 ${panelIndex + 1} 格候选图`,
        })
        for await (const event of events) {
          if (event.type === 'done') continue
          const url = imageToDataUrl(event.image)
          if (url) yield event.type === 'partial' ? { partial: url } : url
        }
      })
      .then((started) => {
        if (!started) useAppStore.getState().pushToast('error', '请先完成正在生成或试排的画格，再生成新候选。')
      })
  }

  const latestPartial = slot.partial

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

        <label className="flex min-h-11 cursor-pointer items-center gap-1.5 text-xs text-ink-2">
          <input
            type="checkbox"
            className="h-3.5 w-3.5"
            checked={panel.useReference}
            disabled={!character.referenceDataUrl || isStreaming}
            onChange={(event) => onPanelChange({ useReference: event.target.checked })}
          />
          带参考图
        </label>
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
          disabled={!panel.scene.trim() || !configured || isStreaming}
          leftIcon={<Play className="h-3.5 w-3.5" />}
        >
          {isStreaming ? '生成中…' : candidates.length > 0 ? '再来一批' : '生成画面'}
        </Button>
        {isStreaming ? (
          <Button
            className="min-h-11"
            variant="secondary"
            onClick={() => session.stop(pageId, panelIndex)}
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
                onClick={() => document.getElementById(`comic-proof-${pageId}`)?.focus()}
              >
                到画布确认
              </Button>
            ) : null}
          </div>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,9rem),1fr))] gap-2.5">
            {candidates.map((url, index) => {
              const selected = panel.selectedImage === url
              const trial = slot.trial === url
              const label = trial ? '试排中' : selected ? '已确认' : '在画布上试排'
              return (
                <div key={url} className="min-w-0 space-y-1">
                  <button
                    type="button"
                    disabled={selected || trial}
                    onClick={() => session.preview(pageId, panelIndex, url)}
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

      <details className="rounded-xl border border-line bg-bg/40 px-3 py-2">
        <summary className="min-h-11 cursor-pointer content-center text-xs text-ink-3 hover:text-ink-2">
          查看合成画面 Prompt
        </summary>
        <pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap font-mono text-[11px] leading-5 text-ink-3">
          {prompt || '填写画面描述后自动拼接'}
        </pre>
      </details>
    </section>
  )
}
