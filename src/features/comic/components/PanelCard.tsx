import { Check, Play, Square, UserPlus } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Badge, type BadgeTone, Button, Textarea } from '@/components/ui'
import { useImageStream } from '@/hooks'
import { cn } from '@/lib/cn'
import {
  buildPanelPrompt,
  type ComicCandidateCount,
  type ComicCharacter,
  type ComicPanelDraft,
  type ComicQuality,
  MAX_CANDIDATES,
} from '@/lib/comic'
import { ENDPOINTS, isEndpointConfigured } from '@/lib/endpoints'
import { isDataUrl } from '@/lib/image-data'
import type { ImageRequest } from '@/lib/openai'

interface PanelCardProps {
  panel: ComicPanelDraft
  panelIndex: number
  character: ComicCharacter
  quality: ComicQuality
  candidateCount: ComicCandidateCount
  onPanelChange: (patch: Partial<ComicPanelDraft>) => void
  onSetReference: (dataUrl: string) => void
}

const STATUS_LABELS = {
  idle: { label: '未生成', tone: 'muted' },
  streaming: { label: '生成中', tone: 'accent' },
  done: { label: '完成', tone: 'success' },
  error: { label: '失败', tone: 'danger' },
  aborted: { label: '已停止', tone: 'warn' },
} as const satisfies Record<string, { label: string; tone: BadgeTone }>

export function PanelCard({
  panel,
  panelIndex,
  character,
  quality,
  candidateCount,
  onPanelChange,
  onSetReference,
}: PanelCardProps) {
  const configured = isEndpointConfigured(ENDPOINTS.image)
  const [candidates, setCandidates] = useState<string[]>(() => (panel.selectedImage ? [panel.selectedImage] : []))
  const panelRef = useRef(panel)
  panelRef.current = panel
  const onPanelChangeRef = useRef(onPanelChange)
  onPanelChangeRef.current = onPanelChange
  const stream = useImageStream()
  const statusMeta: { label: string; tone: BadgeTone } =
    stream.status === 'idle' && panel.selectedImage
      ? { label: '已选图', tone: 'success' }
      : STATUS_LABELS[stream.status]
  const prompt = buildPanelPrompt(character, panel.scene)

  useEffect(() => {
    const urls = stream.images.map((image) => image.url).filter(Boolean)
    if (urls.length === 0) return

    setCandidates((previous) => {
      const added = urls.filter((url) => !previous.includes(url))
      if (added.length === 0) return previous
      return [...added, ...previous].slice(0, MAX_CANDIDATES)
    })

    if (!panelRef.current.selectedImage && urls[0]) {
      onPanelChangeRef.current({ selectedImage: urls[0] })
    }
  }, [stream.images])

  useEffect(() => {
    if (panel.selectedImage && !candidates.includes(panel.selectedImage)) {
      setCandidates((previous) => [panel.selectedImage as string, ...previous].slice(0, MAX_CANDIDATES))
    }
  }, [panel.selectedImage, candidates])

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
      // 一次出多张时不给分片预览，避免中转对 partial_images 的处理不一致
      partialImages: 0,
      referenceImages: reference ? [{ dataUrl: reference, name: 'character-reference.jpg' }] : undefined,
      referenceMode: ENDPOINTS.image.refMode,
      inputFidelity: reference && ENDPOINTS.image.refMode === 'edits' ? 'high' : undefined,
    }

    void stream.start({ baseUrl: ENDPOINTS.image.baseUrl, apiKey: '' }, request, {
      // 图像模型常常要先排队再返回响应头，30 秒默认值不够
      connectTimeoutMs: 120_000,
      idleTimeoutMs: 120_000,
      logLabel: `第 ${panelIndex + 1} 格候选图`,
    })
  }

  const latestPartial = stream.partials[stream.partials.length - 1]

  return (
    <section className="space-y-3 rounded-xl border border-line bg-panel p-4">
      <header className="space-y-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold text-ink">第 {panelIndex + 1} 格</h2>
            <Badge tone={statusMeta.tone}>{statusMeta.label}</Badge>
          </div>
          <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-ink-2">
            <input
              type="checkbox"
              className="h-3 w-3"
              checked={panel.useReference}
              disabled={!character.referenceDataUrl || stream.isStreaming}
              onChange={(event) => onPanelChange({ useReference: event.target.checked })}
            />
            带角色参考
          </label>
        </div>
        <p className="text-[11px] leading-5 text-ink-3">
          {character.referenceDataUrl
            ? panel.useReference
              ? '生成时会把角色参考图发给图片模型。'
              : '当前不带参考图，走纯文生图。'
            : '还没有角色参考图；可以上传，或在候选图上点“设为角色”。'}
        </p>
      </header>

      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-medium text-ink">标题</p>
          <span className="text-[11px] text-ink-3">用 [[ ]] 标橙色，回车换行</span>
        </div>
        <Textarea
          className="min-h-16 text-sm leading-6"
          value={panel.title}
          onChange={(event) => onPanelChange({ title: event.target.value })}
          placeholder="他会想给你[[买衣服]]"
          aria-label={`第 ${panelIndex + 1} 格标题`}
        />
      </div>

      <div className="space-y-2">
        <p className="text-xs font-medium text-ink">画面描述</p>
        <Textarea
          className="min-h-20 text-xs leading-5"
          value={panel.scene}
          onChange={(event) => onPanelChange({ scene: event.target.value })}
          placeholder="角色双手推一团灰色影子，影子反而缠上手臂；横构图，顶部留白"
          aria-label={`第 ${panelIndex + 1} 格画面描述`}
        />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="primary"
          onClick={handleGenerate}
          loading={stream.isStreaming}
          disabled={!panel.scene.trim() || !configured || stream.isStreaming}
          leftIcon={<Play className="h-3.5 w-3.5" />}
        >
          {stream.isStreaming ? '生成中' : candidates.length > 0 ? '再来一批' : '生成'}
        </Button>
        <Button
          variant="secondary"
          onClick={stream.stop}
          disabled={!stream.isStreaming}
          leftIcon={<Square className="h-3.5 w-3.5" />}
        >
          停止
        </Button>
        <span className="text-[11px] text-ink-3">
          每次 {candidateCount} 张 · 质量 {quality}
        </span>
      </div>

      {!configured ? (
        <p className="rounded-lg border border-line bg-warn-soft px-3 py-2 text-[11px] text-warn">
          先在 .env 配置 VITE_DEFAULT_BASE_URL 和 VITE_DEFAULT_MODEL。
        </p>
      ) : null}

      {stream.error ? (
        <p className="rounded-lg border border-line bg-danger-soft px-3 py-2 text-[11px] leading-5 text-danger">
          {stream.error}
        </p>
      ) : null}

      {stream.status === 'aborted' ? <p className="text-[11px] text-warn">已停止；已经返回的图会保留。</p> : null}

      {stream.isStreaming && latestPartial && stream.images.length === 0 ? (
        <div className="space-y-1">
          <p className="text-[11px] text-ink-3">分片预览</p>
          <img
            src={latestPartial.url}
            alt="生成中的分片预览"
            className="w-full rounded-lg border border-line object-cover"
          />
        </div>
      ) : null}

      {candidates.length > 0 ? (
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-ink">候选</p>
            <span className="text-[11px] text-ink-3">
              已选 {panel.selectedImage ? 1 : 0} / {candidates.length}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {candidates.map((url, index) => {
              const selected = panel.selectedImage === url
              return (
                <div key={`${url.length}-${url.slice(-32)}`} className="min-w-0 space-y-1">
                  <button
                    type="button"
                    onClick={() => onPanelChange({ selectedImage: url })}
                    className={cn(
                      'relative block w-full overflow-hidden rounded-lg border transition-all',
                      selected ? 'border-accent ring-2 ring-accent/40' : 'border-line hover:border-accent/60',
                    )}
                    aria-label={`选用第 ${index + 1} 张候选图`}
                  >
                    <img
                      src={url}
                      alt={`第 ${panelIndex + 1} 格候选 ${index + 1}`}
                      className="aspect-[3/2] w-full object-cover"
                      draggable={false}
                    />
                    {selected ? (
                      <span className="absolute top-1.5 right-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-accent text-on-accent">
                        <Check className="h-3 w-3" />
                      </span>
                    ) : null}
                  </button>
                  <button
                    type="button"
                    className="inline-flex w-full items-center justify-center gap-1 rounded-md px-1 py-0.5 text-[10px] text-ink-3 transition-colors hover:bg-hover hover:text-ink disabled:cursor-not-allowed disabled:opacity-50"
                    disabled={!isDataUrl(url)}
                    title={isDataUrl(url) ? '把这张设为角色参考图' : '远端图片需要先下载才能作为参考图'}
                    onClick={() => onSetReference(url)}
                  >
                    <UserPlus className="h-3 w-3" />
                    设为角色
                  </button>
                </div>
              )
            })}
          </div>
        </div>
      ) : (
        <p className="text-[11px] text-ink-3">还没有候选图。填写画面描述后点生成。</p>
      )}

      {stream.usage ? (
        <p className="text-[11px] text-ink-3">
          tokens {stream.usage.inputTokens}/{stream.usage.outputTokens}/{stream.usage.totalTokens}
        </p>
      ) : null}

      <details className="rounded-lg border border-line bg-subtle/30 px-3 py-2">
        <summary className="cursor-pointer text-[11px] text-ink-2">查看最终 prompt（L5）</summary>
        <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap text-[11px] leading-5 text-ink-3">
          {prompt || '填写画面描述后，这里会显示拼好的 prompt。'}
        </pre>
      </details>
    </section>
  )
}
