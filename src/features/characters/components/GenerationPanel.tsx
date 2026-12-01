import { AlertTriangle, Copy, Maximize2, Plus, RotateCcw, Sparkles, Square, Trash } from 'lucide-react'
import { type RefObject, useEffect, useMemo, useState } from 'react'
import { useImageViewer, type ViewerImage } from '@/components/image-viewer'
import { Badge, type BadgeTone, Button, IconButton, Input, Select, Spinner, Textarea } from '@/components/ui'
import {
  buildImagePrompt,
  type CharacterDraft,
  type CharacterShot,
  DEFAULT_SHOT_SIZE,
  MAX_IMPORT_SHOTS,
} from '@/lib/characters'
import { ENDPOINTS, isEndpointConfigured } from '@/lib/endpoints'
import { useAppStore } from '@/store/appStore'
import { type ShotResult, type ShotStatus, useShotGeneration } from '../useShotGeneration'

const STATUS_LABELS: Record<ShotStatus, { label: string; tone: BadgeTone }> = {
  idle: { label: '待生成', tone: 'muted' },
  queued: { label: '排队中', tone: 'muted' },
  streaming: { label: '生成中', tone: 'accent' },
  done: { label: '已写入', tone: 'success' },
  error: { label: '失败', tone: 'danger' },
}

const SIZE_PATTERN = /^\d{3,4}x\d{3,4}$/

interface GenerationPanelProps {
  draft: CharacterDraft
  shots: CharacterShot[]
  onShotsChange: (shots: CharacterShot[]) => void
  onResult: (shot: CharacterShot, result: ShotResult) => void
  onRunningChange: (running: boolean) => void
  stopRef: RefObject<(() => void) | null>
  onViewerChange: (open: boolean) => void
}

export function GenerationPanel({
  draft,
  shots,
  onShotsChange,
  onResult,
  onRunningChange,
  stopRef,
  onViewerChange,
}: GenerationPanelProps) {
  const [overrides, setOverrides] = useState<Record<string, string>>({})
  const [runPrompts, setRunPrompts] = useState<Record<string, string>>({})
  const [panelError, setPanelError] = useState<string | null>(null)
  const viewer = useImageViewer()
  const pushToast = useAppStore((state) => state.pushToast)

  const endpoint = ENDPOINTS.image
  const configured = isEndpointConfigured(endpoint)

  const generation = useShotGeneration({
    onRunningChange,
    onResult,
  })

  const previewImages = useMemo(() => {
    const items: ViewerImage[] = []

    for (const shot of shots) {
      const isActive = generation.activeShotId === shot.id
      const src = isActive && generation.partialUrl ? generation.partialUrl : generation.results[shot.id]?.preview
      if (!src) continue

      items.push({
        id: shot.id,
        src,
        title: shot.purpose,
        alt: `${shot.purpose} 预览`,
        downloadName: shot.purpose,
        meta: {
          用途: shot.role === 'cover' ? '封面' : '参考图',
          尺寸: shot.size,
          提示词:
            isActive && generation.partialUrl
              ? (runPrompts[shot.id] ?? '')
              : (generation.results[shot.id]?.prompt ?? ''),
        },
      })
    }

    return items
  }, [generation.activeShotId, generation.partialUrl, generation.results, runPrompts, shots])

  const openPreview = (shotId: string) => {
    const index = previewImages.findIndex((image) => image.id === shotId)
    if (index < 0) return

    viewer.open(previewImages, index, {
      callbacks: { onOpenChange: onViewerChange },
      actions: [
        {
          id: 'copy-prompt',
          label: '复制提示词',
          icon: <Copy className="h-4 w-4" aria-hidden="true" />,
          onSelect: async (image) => {
            const prompt = typeof image.meta?.提示词 === 'string' ? image.meta.提示词 : ''
            if (!prompt) return
            await navigator.clipboard.writeText(prompt)
            pushToast('success', '提示词已复制')
          },
        },
      ],
    })
  }

  useEffect(() => {
    stopRef.current = generation.stop
    return () => {
      stopRef.current = null
    }
  }, [generation.stop, stopRef])

  const updateShot = (id: string, patch: Partial<CharacterShot>) => {
    onShotsChange(
      shots.map((shot) => {
        if (shot.id === id) return { ...shot, ...patch }
        if (patch.role === 'cover' && shot.role === 'cover') return { ...shot, role: 'reference' }
        return shot
      }),
    )
  }

  const addShot = () => {
    if (shots.length >= MAX_IMPORT_SHOTS) return

    onShotsChange([
      ...shots,
      {
        id: crypto.randomUUID(),
        purpose: '补充设定',
        prompt: '',
        size: DEFAULT_SHOT_SIZE,
        role: 'reference',
      },
    ])
  }

  const removeShot = (id: string) => {
    onShotsChange(shots.filter((shot) => shot.id !== id))
    resetOverride(id)
  }

  const resetOverride = (id: string) => {
    setOverrides((previous) => {
      if (!(id in previous)) return previous
      const next = { ...previous }
      delete next[id]
      return next
    })
  }

  const validateShots = (): string | null => {
    if (shots.length === 0) return '至少添加一个镜头'

    for (const [index, shot] of shots.entries()) {
      if (!shot.prompt.trim()) return `第 ${index + 1} 个镜头还没有画面提示词`
      if (!SIZE_PATTERN.test(shot.size.trim())) return `第 ${index + 1} 个镜头的尺寸不是 宽x高 格式`
    }

    if (shots.filter((shot) => shot.role === 'cover').length > 1) return '只能有一个封面镜头'
    return null
  }

  const startRun = (selected: CharacterShot[]) => {
    const requests = selected.map((shot) => ({
      shot,
      prompt: (overrides[shot.id] ?? buildImagePrompt(draft, shot.prompt)).trim(),
    }))
    if (requests.some(({ prompt }) => !prompt)) {
      setPanelError('本次使用的完整提示词不能为空')
      return
    }
    setRunPrompts(Object.fromEntries(requests.map(({ shot, prompt }) => [shot.id, prompt])))
    setOverrides((previous) => {
      const remaining = { ...previous }
      for (const shot of selected) delete remaining[shot.id]
      return remaining
    })
    void generation.generateAll(requests)
  }

  const handleGenerateAll = () => {
    setPanelError(null)
    const error = validateShots()
    if (error) {
      setPanelError(error)
      return
    }

    startRun(shots)
  }

  const handleRegenerate = (shot: CharacterShot) => {
    setPanelError(null)
    if (!shot.prompt.trim()) {
      setPanelError('这个镜头还没有画面提示词')
      return
    }
    if (!SIZE_PATTERN.test(shot.size.trim())) {
      setPanelError('尺寸不是 宽x高 格式')
      return
    }

    startRun([shot])
  }

  const doneCount = Object.values(generation.statuses).filter((status) => status === 'done').length

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="primary"
            onClick={handleGenerateAll}
            disabled={generation.isRunning || !configured || shots.length === 0}
            leftIcon={<Sparkles className="h-4 w-4" />}
          >
            {generation.isRunning ? '生成中…' : `一键生成全部（${shots.length}）`}
          </Button>
          {generation.isRunning ? (
            <Button variant="secondary" onClick={generation.stop} leftIcon={<Square className="h-3.5 w-3.5" />}>
              停止
            </Button>
          ) : null}
          <Button
            variant="secondary"
            onClick={addShot}
            disabled={generation.isRunning || shots.length >= MAX_IMPORT_SHOTS}
            leftIcon={<Plus className="h-3.5 w-3.5" />}
          >
            新增镜头
          </Button>
        </div>

        <div className="flex items-center gap-2 text-xs text-ink-3">
          {doneCount > 0 ? <Badge tone="success">已完成 {doneCount}</Badge> : null}
          <span>上限 {MAX_IMPORT_SHOTS} 张</span>
        </div>
      </div>

      {!configured ? (
        <div className="flex items-center gap-2 rounded-xl border border-warn/35 bg-warn-soft px-3 py-2 text-xs text-warn">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>未配置图片端点：请在 .env 设置 VITE_DEFAULT_BASE_URL 与 VITE_DEFAULT_MODEL。</span>
        </div>
      ) : null}

      {panelError ? (
        <p className="rounded-xl border border-danger/35 bg-danger-soft px-3 py-2 text-xs text-danger">{panelError}</p>
      ) : null}

      <div className="space-y-3">
        {shots.map((shot, index) => {
          const status = generation.statuses[shot.id] ?? 'idle'
          const statusInfo = STATUS_LABELS[status]
          const fullPrompt = overrides[shot.id] ?? buildImagePrompt(draft, shot.prompt)
          const isActive = generation.activeShotId === shot.id
          const preview =
            isActive && generation.partialUrl ? generation.partialUrl : generation.results[shot.id]?.preview

          return (
            <article key={shot.id} className="space-y-3 rounded-xl border border-line bg-bg/50 p-3.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs font-semibold text-ink-3">#{index + 1}</span>
                <Input
                  value={shot.purpose}
                  onChange={(event) => updateShot(shot.id, { purpose: event.target.value })}
                  placeholder="镜头用途"
                  className="h-8 max-w-48 text-xs"
                  disabled={generation.isRunning}
                />
                <div className="w-28">
                  <Select
                    value={shot.role}
                    onChange={(event) =>
                      updateShot(shot.id, { role: event.target.value === 'cover' ? 'cover' : 'reference' })
                    }
                    className="h-8 text-xs"
                    disabled={generation.isRunning}
                  >
                    <option value="cover">设为封面</option>
                    <option value="reference">存为参考图</option>
                  </Select>
                </div>
                <Input
                  value={shot.size}
                  onChange={(event) => updateShot(shot.id, { size: event.target.value })}
                  placeholder="1024x1536"
                  className="h-8 w-28 font-mono text-xs"
                  disabled={generation.isRunning}
                  spellCheck={false}
                />
                <Badge tone={statusInfo.tone}>{statusInfo.label}</Badge>
                <span className="flex-1" />
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => handleRegenerate(shot)}
                  disabled={generation.isRunning || !configured}
                  leftIcon={<RotateCcw className="h-3.5 w-3.5" />}
                >
                  单张生成
                </Button>
                <IconButton
                  size="sm"
                  label="删除镜头"
                  onClick={() => removeShot(shot.id)}
                  disabled={generation.isRunning}
                  className="hover:text-danger"
                >
                  <Trash className="h-3.5 w-3.5" />
                </IconButton>
              </div>

              <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
                <div className="space-y-2">
                  <Textarea
                    value={shot.prompt}
                    onChange={(event) => updateShot(shot.id, { prompt: event.target.value })}
                    placeholder="镜头画面指令：构图、视角、动作、展示重点"
                    className="min-h-18 text-xs"
                    disabled={generation.isRunning}
                  />

                  <details className="rounded-lg border border-line bg-panel px-3 py-1.5">
                    <summary className="cursor-pointer text-[11px] text-ink-3 hover:text-ink-2">
                      完整提示词（仅对下一次生成生效，不随角色卡保存）
                      {shot.id in overrides ? <span className="ml-2 text-warn">已覆盖</span> : null}
                    </summary>
                    <label className="mt-2 flex items-center gap-2 text-xs text-ink-2">
                      <input
                        type="checkbox"
                        checked={shot.id in overrides}
                        disabled={generation.isRunning}
                        onChange={(event) => {
                          if (event.target.checked) setOverrides((previous) => ({ ...previous, [shot.id]: fullPrompt }))
                          else resetOverride(shot.id)
                        }}
                      />
                      为下一次生成覆盖完整提示词
                    </label>
                    <Textarea
                      aria-label="本次生成的完整提示词"
                      readOnly={!(shot.id in overrides)}
                      value={fullPrompt}
                      onChange={(event) => setOverrides((previous) => ({ ...previous, [shot.id]: event.target.value }))}
                      className="mt-2 min-h-36 font-mono text-[11px] leading-5"
                      disabled={generation.isRunning}
                    />
                    {shot.id in overrides ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => resetOverride(shot.id)}
                        disabled={generation.isRunning}
                        className="mt-1"
                      >
                        恢复自动拼接
                      </Button>
                    ) : null}
                  </details>
                </div>

                {preview ? (
                  <button
                    type="button"
                    onClick={() => openPreview(shot.id)}
                    aria-label={`预览 ${shot.purpose}`}
                    className="group relative block h-32 w-24 shrink-0 cursor-zoom-in overflow-hidden rounded-xl border border-line bg-panel"
                  >
                    <img src={preview} alt={`${shot.purpose} 预览`} className="h-full w-full object-cover" />
                    <span className="absolute bottom-1 right-1 flex h-5 w-5 items-center justify-center rounded bg-scrim/75 text-ink opacity-0 transition-opacity group-hover:opacity-100">
                      <Maximize2 className="h-3 w-3" />
                    </span>
                  </button>
                ) : status === 'streaming' ? (
                  <div className="flex h-32 w-24 shrink-0 flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-accent/40 bg-accent-soft/30 text-[11px] text-accent">
                    <Spinner className="h-4 w-4" />
                    <span>生成中</span>
                  </div>
                ) : null}
              </div>

              {generation.errors[shot.id] ? (
                <p className="rounded-lg border border-danger/35 bg-danger-soft px-3 py-2 text-xs text-danger">
                  {generation.errors[shot.id]}
                </p>
              ) : null}
            </article>
          )
        })}
      </div>
    </section>
  )
}
