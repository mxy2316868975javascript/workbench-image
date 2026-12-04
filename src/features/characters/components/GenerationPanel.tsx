import {
  AlertTriangle,
  Copy,
  FileText,
  Maximize2,
  Plus,
  RotateCcw,
  ScanFace,
  Sparkles,
  Square,
  Trash,
} from 'lucide-react'
import { type RefObject, useEffect, useMemo, useState } from 'react'
import { useImageViewer, type ViewerImage } from '@/components/image-viewer'
import { Badge, type BadgeTone, Button, IconButton, Input, Select, Spinner, Textarea } from '@/components/ui'
import {
  buildCharacterPrompt,
  buildShotPrompt,
  type CharacterDraft,
  type CharacterShot,
  createCharacterShot,
  createThreeViewShots,
  MAX_SHOTS,
  SHOT_NEGATIVE_MAX_LENGTH,
  SHOT_PROMPT_MAX_LENGTH,
} from '@/lib/characters'
import { ENDPOINTS, isEndpointConfigured } from '@/lib/endpoints'
import type { GenerationOptions } from '@/lib/generation/types'
import { PROMPT_PRESETS, type PromptPreset } from '@/lib/promptPresets'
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

export interface AvailableReference {
  id: string
  label: string
  dataUrl: string
  kind: 'cover' | 'reference'
  shotId?: string
}

interface GenerationPanelProps {
  draft: CharacterDraft
  shots: CharacterShot[]
  generationOptions: GenerationOptions
  availableReferences: AvailableReference[]
  onShotsChange: (shots: CharacterShot[]) => void
  onGenerationChange: (patch: Partial<GenerationOptions>) => void
  onResult: (shot: CharacterShot, result: ShotResult) => void
  onRunningChange: (running: boolean) => void
  stopRef: RefObject<(() => void) | null>
  onViewerChange: (open: boolean) => void
}

export function GenerationPanel({
  draft,
  shots,
  generationOptions,
  availableReferences,
  onShotsChange,
  onGenerationChange,
  onResult,
  onRunningChange,
  stopRef,
  onViewerChange,
}: GenerationPanelProps) {
  const [runPrompts, setRunPrompts] = useState<Record<string, string>>({})
  const [panelError, setPanelError] = useState<string | null>(null)
  const viewer = useImageViewer()
  const pushToast = useAppStore((state) => state.pushToast)

  const endpoint = ENDPOINTS.image
  const configured = isEndpointConfigured(endpoint)

  const generation = useShotGeneration({
    generation: generationOptions,
    onRunningChange,
    onResult,
  })

  const previewImages = useMemo(() => {
    const items: ViewerImage[] = []

    for (const shot of shots) {
      const isActive = generation.activeShotId === shot.id
      const result = generation.results[shot.id]
      const saved = availableReferences.find((reference) => reference.shotId === shot.id)
      const src = isActive && generation.partialUrl ? generation.partialUrl : (result?.preview ?? saved?.dataUrl)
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
          seed:
            result?.seed ??
            shot.seed ??
            (generationOptions.seedMode === 'fixed' ? generationOptions.seed : null) ??
            '随机',
          负向词: result?.negativePrompt ?? (shot.negativePrompt === null ? '继承卡片' : shot.negativePrompt || '无'),
          参考图: shot.referenceIds.length,
          提示词: isActive && generation.partialUrl ? (runPrompts[shot.id] ?? '') : (result?.prompt ?? shot.prompt),
        },
      })
    }

    return items
  }, [
    availableReferences,
    generation.activeShotId,
    generation.partialUrl,
    generation.results,
    generationOptions,
    runPrompts,
    shots,
  ])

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

  const coverId = availableReferences.find((reference) => reference.kind === 'cover')?.id ?? null
  const referenceById = new Map(availableReferences.map((reference) => [reference.id, reference]))

  const resolveReferenceIds = (shot: CharacterShot): string[] => {
    if (shot.referenceIds.length > 0) return shot.referenceIds
    if ((shot.promptMode === 'legacy' || shot.view) && shot.role !== 'cover' && coverId) return [coverId]
    return []
  }

  const referenceDataUrlsFor = (shot: CharacterShot): string[] =>
    resolveReferenceIds(shot)
      .map((id) => referenceById.get(id)?.dataUrl)
      .filter((value): value is string => Boolean(value))
      .slice(0, 3)

  const fullPromptFor = (shot: CharacterShot): string =>
    buildShotPrompt(draft, shot, { referenceCount: referenceDataUrlsFor(shot).length })

  const convertToFull = (shot: CharacterShot) => {
    const prompt = fullPromptFor(shot).trim()
    // 旧模板可能自动用了封面；转 full 后要把它变成显式参考图，避免提示词里提到参考图但请求没带。
    updateShot(shot.id, { prompt, promptMode: 'full', referenceIds: resolveReferenceIds(shot) })
  }

  const insertCharacterCard = (shot: CharacterShot) => {
    const block = buildCharacterPrompt(draft).trim()
    if (!block) return
    const prompt = shot.prompt.trim() ? `${shot.prompt.trim()}\n\n${block}` : block
    updateShot(shot.id, { prompt })
  }

  /** 预设只把文本写进镜头，应用后可继续改；不建立隐藏关联。 */
  const applyPreset = (shot: CharacterShot, preset: PromptPreset) => {
    updateShot(shot.id, {
      prompt: preset.prompt,
      promptMode: 'full',
      negativePrompt: preset.negativePrompt,
      size: preset.size,
      seed: null,
    })
  }

  const copyPromptText = async (text: string) => {
    if (!text.trim()) return
    try {
      await navigator.clipboard.writeText(text)
      pushToast('success', '提示词已复制')
    } catch {
      pushToast('error', '剪贴板不可用，请手动复制')
    }
  }

  const addShot = () => {
    if (shots.length >= MAX_SHOTS) return
    onShotsChange([...shots, createCharacterShot({ purpose: '补充设定', role: 'reference' })])
  }

  const removeShot = (id: string) => {
    onShotsChange(shots.filter((shot) => shot.id !== id))
  }

  const viewShots = shots.filter((shot) => shot.view)
  const missingViews = createThreeViewShots().filter(
    (candidate) => !viewShots.some((shot) => shot.view === candidate.view),
  )
  const orderedShots = [...shots].sort((a, b) => {
    const rank = (shot: CharacterShot) => (shot.role === 'cover' ? 0 : shot.view ? 1 : 2)
    return rank(a) - rank(b)
  })
  const addMissingViews = () => {
    if (missingViews.length === 0) return
    onShotsChange([...shots, ...missingViews].slice(0, MAX_SHOTS))
  }

  const validateShots = (): string | null => {
    if (shots.length === 0) return '至少添加一个镜头'

    for (const [index, shot] of shots.entries()) {
      if (!shot.prompt.trim()) return `第 ${index + 1} 个镜头还没有画面提示词`
      if (shot.prompt.length > SHOT_PROMPT_MAX_LENGTH) {
        return `第 ${index + 1} 个镜头提示词最多 ${SHOT_PROMPT_MAX_LENGTH} 字`
      }
      if (shot.negativePrompt !== null && shot.negativePrompt.length > SHOT_NEGATIVE_MAX_LENGTH) {
        return `第 ${index + 1} 个镜头负向词最多 ${SHOT_NEGATIVE_MAX_LENGTH} 字`
      }
      if (!SIZE_PATTERN.test(shot.size.trim())) return `第 ${index + 1} 个镜头的尺寸不是 宽x高 格式`
    }

    if (shots.filter((shot) => shot.role === 'cover').length > 1) return '只能有一个封面镜头'
    return null
  }

  const startRun = (selected: CharacterShot[]) => {
    const requests = selected.map((shot) => {
      const referenceDataUrls = referenceDataUrlsFor(shot)
      const prompt = buildShotPrompt(draft, shot, { referenceCount: referenceDataUrls.length }).trim()
      const seed =
        shot.seed ?? (generationOptions.seedMode === 'fixed' ? (generationOptions.seed ?? undefined) : undefined)
      return {
        shot,
        prompt,
        negativePrompt: shot.negativePrompt,
        referenceDataUrls,
        autoUseCover:
          (shot.promptMode === 'legacy' || Boolean(shot.view)) &&
          shot.role !== 'cover' &&
          shot.referenceIds.length === 0,
        seed,
      }
    })
    if (requests.some(({ prompt }) => !prompt)) {
      setPanelError('本次使用的完整提示词不能为空')
      return
    }
    setRunPrompts(Object.fromEntries(requests.map(({ shot, prompt }) => [shot.id, prompt])))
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
            disabled={generation.isRunning || shots.length >= MAX_SHOTS}
            leftIcon={<Plus className="h-3.5 w-3.5" />}
          >
            新增镜头
          </Button>
          {viewShots.length > 0 ? (
            <Button
              variant="secondary"
              onClick={() => startRun(viewShots)}
              disabled={generation.isRunning || !configured}
              leftIcon={<ScanFace className="h-3.5 w-3.5" />}
            >
              生成三视图（{viewShots.length}）
            </Button>
          ) : null}
          {missingViews.length > 0 ? (
            <Button
              variant="ghost"
              onClick={addMissingViews}
              disabled={generation.isRunning || shots.length >= MAX_SHOTS}
              leftIcon={<Plus className="h-3.5 w-3.5" />}
            >
              补三视图
            </Button>
          ) : null}
        </div>

        <div className="flex items-center gap-2 text-xs text-ink-3">
          {doneCount > 0 ? <Badge tone="success">已完成 {doneCount}</Badge> : null}
          <span>上限 {MAX_SHOTS} 张</span>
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

      <details className="rounded-xl border border-line bg-bg/40 px-3 py-2">
        <summary className="cursor-pointer text-xs text-ink-3 hover:text-ink-2">
          高级参数：负向词 / seed / 一致性
        </summary>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <div className="space-y-1 text-xs text-ink-2">
            <span>负向词</span>
            <Textarea
              aria-label="负向词"
              value={generationOptions.negativePrompt}
              onChange={(event) => onGenerationChange({ negativePrompt: event.target.value })}
              className="min-h-20 text-xs"
              disabled={generation.isRunning}
            />
          </div>
          <div className="space-y-2 text-xs text-ink-2">
            <div className="block space-y-1">
              <span>seed</span>
              <Select
                aria-label="seed 模式"
                value={generationOptions.seedMode}
                onChange={(event) =>
                  onGenerationChange({ seedMode: event.target.value === 'fixed' ? 'fixed' : 'random' })
                }
                className="h-8 text-xs"
                disabled={generation.isRunning}
              >
                <option value="random">随机</option>
                <option value="fixed">固定</option>
              </Select>
            </div>
            {generationOptions.seedMode === 'fixed' ? (
              <div className="block space-y-1">
                <span>seed 值</span>
                <Input
                  aria-label="seed 值"
                  type="number"
                  min={0}
                  value={generationOptions.seed ?? ''}
                  onChange={(event) => {
                    const value = Number(event.target.value)
                    onGenerationChange({ seed: Number.isFinite(value) ? Math.max(0, Math.trunc(value)) : null })
                  }}
                  className="h-8 font-mono text-xs"
                  disabled={generation.isRunning}
                />
              </div>
            ) : null}
            <div className="block space-y-1">
              <span>一致性</span>
              <Select
                aria-label="一致性"
                value={generationOptions.consistency.mode}
                onChange={(event) =>
                  onGenerationChange({
                    consistency: {
                      ...generationOptions.consistency,
                      mode:
                        event.target.value === 'off' ? 'off' : event.target.value === 'score' ? 'score' : 'auto-retry',
                    },
                  })
                }
                className="h-8 text-xs"
                disabled={generation.isRunning}
              >
                <option value="auto-retry">自动评分，低于阈值重试</option>
                <option value="score">只评分，不重试</option>
                <option value="off">关闭评分</option>
              </Select>
            </div>
            {generationOptions.consistency.mode !== 'off' ? (
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <span>阈值</span>
                  <Input
                    aria-label="一致性阈值"
                    type="number"
                    min={0}
                    max={100}
                    value={generationOptions.consistency.threshold}
                    onChange={(event) =>
                      onGenerationChange({
                        consistency: {
                          ...generationOptions.consistency,
                          threshold: Math.max(0, Math.min(100, Number(event.target.value) || 0)),
                        },
                      })
                    }
                    className="h-8 text-xs"
                    disabled={generation.isRunning}
                  />
                </div>
                <div className="space-y-1">
                  <span>重试次数</span>
                  <Input
                    aria-label="一致性重试次数"
                    type="number"
                    min={0}
                    max={3}
                    value={generationOptions.consistency.maxRetries}
                    onChange={(event) =>
                      onGenerationChange({
                        consistency: {
                          ...generationOptions.consistency,
                          maxRetries: Math.max(0, Math.min(3, Number(event.target.value) || 0)),
                        },
                      })
                    }
                    className="h-8 text-xs"
                    disabled={generation.isRunning}
                  />
                </div>
              </div>
            ) : null}
            <p className="text-[11px] leading-4 text-ink-3">
              评分走文本端点；未配置或模型不支持图片时只出图，不评分。seed 和负向词只有部分中转支持。
            </p>
          </div>
        </div>
      </details>

      <div className="space-y-3">
        {orderedShots.map((shot, index) => {
          const status = generation.statuses[shot.id] ?? 'idle'
          const statusInfo = STATUS_LABELS[status]
          const fullPrompt = fullPromptFor(shot)
          const isLegacy = shot.promptMode === 'legacy'
          const isActive = generation.activeShotId === shot.id
          const savedReference = availableReferences.find((reference) => reference.shotId === shot.id)
          const preview =
            isActive && generation.partialUrl
              ? generation.partialUrl
              : (generation.results[shot.id]?.preview ?? savedReference?.dataUrl)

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
                    disabled={generation.isRunning || Boolean(shot.view)}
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
                {shot.view ? <Badge tone="accent">三视图</Badge> : null}
                {isLegacy ? <Badge tone="warn">旧模板</Badge> : null}
                <Badge tone={statusInfo.tone}>{statusInfo.label}</Badge>
                {generation.results[shot.id]?.score !== null && generation.results[shot.id]?.score !== undefined ? (
                  <Badge
                    tone={
                      (generation.results[shot.id]?.score ?? 0) >= 80
                        ? 'success'
                        : (generation.results[shot.id]?.score ?? 0) >= 60
                          ? 'warn'
                          : 'danger'
                    }
                  >
                    一致性 {generation.results[shot.id]?.score}
                  </Badge>
                ) : null}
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
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <span className="text-[11px] text-ink-2">
                      {isLegacy ? '画面描述（旧模板会自动拼接）' : '完整提示词（原样发送）'}
                    </span>
                    <div className="flex flex-wrap items-center gap-2">
                      <Select
                        value=""
                        onChange={(event) => {
                          const preset = PROMPT_PRESETS.find((item) => item.id === event.target.value)
                          if (preset) applyPreset(shot, preset)
                        }}
                        className="h-7 max-w-44 text-[11px]"
                        disabled={generation.isRunning}
                        aria-label={`第 ${index + 1} 个镜头应用提示词预设`}
                      >
                        <option value="">应用预设…</option>
                        {PROMPT_PRESETS.map((preset) => (
                          <option key={preset.id} value={preset.id}>
                            {preset.name}
                          </option>
                        ))}
                      </Select>
                      {isLegacy ? (
                        <span className="text-[10px] text-ink-3">转为完整提示词后只发文本框内容</span>
                      ) : (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => insertCharacterCard(shot)}
                          disabled={generation.isRunning}
                          leftIcon={<FileText className="h-3.5 w-3.5" />}
                        >
                          插入角色卡
                        </Button>
                      )}
                    </div>
                  </div>
                  <Textarea
                    value={shot.prompt}
                    onChange={(event) => updateShot(shot.id, { prompt: event.target.value })}
                    placeholder={
                      isLegacy
                        ? '旧模板镜头指令：构图、视角、动作、展示重点'
                        : '直接写发给模型的完整提示词；画风、角色、尺寸、文字和背景都写在这里'
                    }
                    className="min-h-24 text-xs"
                    disabled={generation.isRunning}
                  />

                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[10px] text-ink-3">
                    <span>尺寸 {shot.size}</span>
                    <span>
                      seed{' '}
                      {shot.seed ??
                        (generationOptions.seedMode === 'fixed' ? (generationOptions.seed ?? '卡片未设置') : '随机')}
                    </span>
                    <span
                      className="max-w-full truncate"
                      title={
                        shot.negativePrompt === null
                          ? generationOptions.negativePrompt || '卡片默认负向词为空'
                          : shot.negativePrompt || '不使用负向词'
                      }
                    >
                      负向词{' '}
                      {shot.negativePrompt === null
                        ? '继承卡片'
                        : shot.negativePrompt.trim()
                          ? shot.negativePrompt.trim().slice(0, 32)
                          : '无'}
                    </span>
                    <span>参考图 {referenceDataUrlsFor(shot).length}</span>
                    {shot.promptMode === 'full' ? <span className="text-success">full 原样发送</span> : null}
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-1">
                      <span className="text-[11px] text-ink-2">参考图（最多 3 张）</span>
                      <span className="text-[10px] text-ink-3">
                        {shot.referenceIds.length === 0
                          ? (isLegacy || shot.view) && shot.role !== 'cover' && coverId
                            ? '不选则自动用封面'
                            : '不选则不使用参考图'
                          : null}
                      </span>
                    </div>
                    {availableReferences.length === 0 ? (
                      <p className="text-[10px] text-ink-3">还没有参考图；生成封面或上传参考图后会自动出现在这里。</p>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {availableReferences.map((reference) => {
                          const checked = shot.referenceIds.includes(reference.id)
                          return (
                            <label
                              key={reference.id}
                              className={`flex cursor-pointer items-center gap-1 rounded-lg border px-1.5 py-1 text-[10px] ${
                                checked
                                  ? 'border-accent/50 bg-accent-soft text-accent'
                                  : 'border-line bg-panel text-ink-3'
                              }`}
                            >
                              <input
                                type="checkbox"
                                className="h-3 w-3"
                                checked={checked}
                                disabled={generation.isRunning}
                                onChange={() => {
                                  const next = checked
                                    ? shot.referenceIds.filter((id) => id !== reference.id)
                                    : [...shot.referenceIds, reference.id].slice(0, 3)
                                  updateShot(shot.id, { referenceIds: next })
                                }}
                              />
                              <img
                                src={reference.dataUrl}
                                alt=""
                                className="h-6 w-6 rounded object-cover"
                                draggable={false}
                              />
                              <span className="max-w-20 truncate">{reference.label}</span>
                            </label>
                          )
                        })}
                      </div>
                    )}
                  </div>

                  <details className="rounded-lg border border-line bg-panel px-3 py-1.5">
                    <summary className="cursor-pointer text-[11px] text-ink-3 hover:text-ink-2">
                      最终发送内容
                      {isLegacy ? <span className="ml-2 text-warn">旧模板拼接</span> : null}
                    </summary>
                    <pre className="mt-2 max-h-56 overflow-auto whitespace-pre-wrap break-words rounded bg-bg/60 p-2 font-mono text-[11px] leading-5 text-ink-2">
                      {fullPrompt || '（空）'}
                    </pre>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => void copyPromptText(fullPrompt)}
                        disabled={!fullPrompt.trim()}
                        leftIcon={<Copy className="h-3.5 w-3.5" />}
                      >
                        复制提示词
                      </Button>
                      {isLegacy ? (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => convertToFull(shot)}
                          disabled={generation.isRunning || !fullPrompt.trim()}
                        >
                          转为完整提示词
                        </Button>
                      ) : null}
                    </div>
                  </details>

                  <details className="rounded-lg border border-line bg-panel px-3 py-1.5">
                    <summary className="cursor-pointer text-[11px] text-ink-3 hover:text-ink-2">
                      本镜头参数：负向词 / seed
                    </summary>
                    <div className="mt-2 space-y-2 text-xs text-ink-2">
                      <label className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={shot.negativePrompt === null}
                          disabled={generation.isRunning}
                          onChange={(event) =>
                            updateShot(shot.id, { negativePrompt: event.target.checked ? null : '' })
                          }
                        />
                        继承卡片默认负向词
                      </label>
                      {shot.negativePrompt === null ? (
                        <p className="text-[10px] text-ink-3">
                          {generationOptions.negativePrompt || '卡片默认负向词为空'}
                        </p>
                      ) : (
                        <Textarea
                          aria-label={`第 ${index + 1} 个镜头负向词`}
                          value={shot.negativePrompt}
                          onChange={(event) => updateShot(shot.id, { negativePrompt: event.target.value })}
                          placeholder="留空表示不使用负向词"
                          className="min-h-16 text-xs"
                          disabled={generation.isRunning}
                        />
                      )}
                      <div className="space-y-1">
                        <span>seed（留空继承卡片）</span>
                        <Input
                          aria-label={`第 ${index + 1} 个镜头 seed`}
                          type="number"
                          min={0}
                          value={shot.seed ?? ''}
                          onChange={(event) => {
                            const value = Number(event.target.value)
                            updateShot(shot.id, {
                              seed:
                                event.target.value.trim() && Number.isFinite(value)
                                  ? Math.max(0, Math.trunc(value))
                                  : null,
                            })
                          }}
                          className="h-8 font-mono text-xs"
                          disabled={generation.isRunning}
                        />
                      </div>
                      <p className="text-[10px] text-ink-3">
                        卡片级 seed：
                        {generationOptions.seedMode === 'fixed' ? (generationOptions.seed ?? '未设置') : '随机'}
                      </p>
                    </div>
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
