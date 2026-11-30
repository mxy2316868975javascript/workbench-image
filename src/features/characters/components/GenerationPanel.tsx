import { Plus, RotateCcw, Sparkles, Square, Trash } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Badge, type BadgeTone, Button, IconButton, Input, Select, Spinner, Textarea } from '@/components/ui'
import {
  buildImagePrompt,
  type CharacterDraft,
  type CharacterImportShot,
  DEFAULT_SHOT_SIZE,
  MAX_IMPORT_SHOTS,
} from '@/lib/characters'
import { describeEndpoint, ENDPOINTS, isEndpointConfigured } from '@/lib/endpoints'
import { type ShotResult, type ShotStatus, useShotGeneration } from '../useShotGeneration'

const STATUS_LABELS: Record<ShotStatus, { label: string; tone: BadgeTone }> = {
  idle: { label: '未生成', tone: 'muted' },
  queued: { label: '排队中', tone: 'muted' },
  streaming: { label: '生成中', tone: 'accent' },
  done: { label: '已生成', tone: 'success' },
  error: { label: '失败', tone: 'danger' },
}

const SIZE_PATTERN = /^\d{3,4}x\d{3,4}$/

interface GenerationPanelProps {
  draft: CharacterDraft
  initialShots: CharacterImportShot[]
  onResult: (shot: CharacterImportShot, result: ShotResult) => void
  onRunningChange: (running: boolean) => void
}

export function GenerationPanel({ draft, initialShots, onResult, onRunningChange }: GenerationPanelProps) {
  const [shots, setShots] = useState<CharacterImportShot[]>(() => initialShots.map((shot) => ({ ...shot })))
  const [overrides, setOverrides] = useState<Record<string, string>>({})
  const [panelError, setPanelError] = useState<string | null>(null)

  const endpoint = ENDPOINTS.image
  const configured = isEndpointConfigured(endpoint)

  const generation = useShotGeneration({
    resolvePrompt: (shot) => overrides[shot.id] ?? buildImagePrompt(draft, shot.prompt),
    onResult,
  })

  useEffect(() => {
    onRunningChange(generation.isRunning)
  }, [generation.isRunning, onRunningChange])

  const updateShot = (id: string, patch: Partial<CharacterImportShot>) => {
    setShots((previous) =>
      previous.map((shot) => {
        if (shot.id === id) return { ...shot, ...patch }
        if (patch.role === 'cover' && shot.role === 'cover') return { ...shot, role: 'reference' }
        return shot
      }),
    )
  }

  const addShot = () => {
    if (shots.length >= MAX_IMPORT_SHOTS) return

    setShots((previous) => [
      ...previous,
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
    setShots((previous) => previous.filter((shot) => shot.id !== id))
    setOverrides((previous) => {
      if (!(id in previous)) return previous
      const next = { ...previous }
      delete next[id]
      return next
    })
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

  const handleGenerateAll = () => {
    setPanelError(null)
    const error = validateShots()
    if (error) {
      setPanelError(error)
      return
    }

    void generation.generateAll(shots)
  }

  const handleRegenerate = (shot: CharacterImportShot) => {
    setPanelError(null)
    if (!shot.prompt.trim()) {
      setPanelError('这个镜头还没有画面提示词')
      return
    }
    if (!SIZE_PATTERN.test(shot.size.trim())) {
      setPanelError('尺寸不是 宽x高 格式')
      return
    }

    void generation.regenerate(shot)
  }

  const doneCount = Object.values(generation.statuses).filter((status) => status === 'done').length

  return (
    <section className="space-y-3 rounded-xl border border-line bg-panel p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-semibold text-ink">出图镜头</h3>
            <Badge>{shots.length} 张</Badge>
            {doneCount > 0 ? <Badge tone="success">已完成 {doneCount}</Badge> : null}
          </div>
          <p className="mt-0.5 text-[11px] leading-5 text-ink-3">
            每张按“画风 + 角色卡 + 镜头指令”拼提示词，顺序生成，结果直接进封面和参考图。
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px] text-ink-3">
          <Badge tone={configured ? 'success' : 'warn'}>{configured ? '图片端点已配置' : '图片端点未配置'}</Badge>
          <span className="max-w-40 truncate">{describeEndpoint(endpoint.baseUrl)}</span>
          <span>·</span>
          <span className="max-w-32 truncate">{endpoint.model || '未填写模型'}</span>
        </div>
      </div>

      {!configured ? (
        <p className="rounded-lg border border-line bg-warn-soft px-3 py-2 text-[11px] leading-5 text-warn">
          先在 .env 配置 VITE_DEFAULT_BASE_URL、VITE_DEFAULT_MODEL 和 RELAY_TARGET，再用代理注入 Key。
        </p>
      ) : null}

      {panelError ? (
        <p className="rounded-lg border border-line bg-danger-soft px-3 py-2 text-[11px] leading-5 text-danger">
          {panelError}
        </p>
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
            <article key={shot.id} className="space-y-3 rounded-lg border border-line bg-subtle/30 p-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-medium text-ink-3">#{index + 1}</span>
                <Input
                  value={shot.purpose}
                  onChange={(event) => updateShot(shot.id, { purpose: event.target.value })}
                  placeholder="用途"
                  className="h-8 max-w-52 text-[11px]"
                  disabled={generation.isRunning}
                />
                <Select
                  value={shot.role}
                  onChange={(event) =>
                    updateShot(shot.id, { role: event.target.value === 'cover' ? 'cover' : 'reference' })
                  }
                  className="h-8 w-24 text-[11px]"
                  disabled={generation.isRunning}
                >
                  <option value="cover">封面</option>
                  <option value="reference">参考图</option>
                </Select>
                <Input
                  value={shot.size}
                  onChange={(event) => updateShot(shot.id, { size: event.target.value })}
                  placeholder="1024x1536"
                  className="h-8 w-28 font-mono text-[11px]"
                  disabled={generation.isRunning}
                  spellCheck={false}
                />
                <Badge tone={statusInfo.tone}>{statusInfo.label}</Badge>
                <span className="flex-1" />
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => handleRegenerate(shot)}
                  disabled={generation.isRunning || !configured}
                  leftIcon={<RotateCcw className="h-3.5 w-3.5" />}
                >
                  重新生成
                </Button>
                <IconButton
                  size="sm"
                  label="删除镜头"
                  onClick={() => removeShot(shot.id)}
                  disabled={generation.isRunning}
                  className="text-ink-3 hover:text-danger disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Trash className="h-3.5 w-3.5" />
                </IconButton>
              </div>

              <Textarea
                value={shot.prompt}
                onChange={(event) => updateShot(shot.id, { prompt: event.target.value })}
                placeholder="这一张的画面指令：构图、视角、动作、展示重点"
                className="min-h-16 text-[12px]"
                disabled={generation.isRunning}
              />

              <details className="rounded-lg border border-line bg-panel px-3 py-2">
                <summary className="cursor-pointer text-[11px] text-ink-2">
                  完整提示词（可改）
                  {overrides[shot.id] ? <span className="ml-2 text-warn">已手改</span> : null}
                </summary>
                <Textarea
                  value={fullPrompt}
                  onChange={(event) => setOverrides((previous) => ({ ...previous, [shot.id]: event.target.value }))}
                  className="mt-2 min-h-40 font-mono text-[11px] leading-5"
                  disabled={generation.isRunning}
                />
                {overrides[shot.id] ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => resetOverride(shot.id)}
                    disabled={generation.isRunning}
                    className="mt-1"
                  >
                    按字段重置
                  </Button>
                ) : null}
              </details>

              {generation.errors[shot.id] ? (
                <p className="rounded-lg border border-line bg-danger-soft px-3 py-2 text-[11px] leading-5 text-danger">
                  {generation.errors[shot.id]}
                </p>
              ) : null}

              {preview ? (
                <div className="flex items-start gap-2">
                  <img
                    src={preview}
                    alt={`${shot.purpose} 预览`}
                    className="h-48 w-36 rounded-lg border border-line bg-panel object-cover"
                  />
                  <div className="space-y-1 text-[11px] leading-5 text-ink-3">
                    <p>{isActive ? '正在接收生成片段' : '已生成，保存时写入角色卡'}</p>
                    <p>{shot.role === 'cover' ? '会作为封面' : '会作为参考图'}</p>
                  </div>
                </div>
              ) : status === 'streaming' ? (
                <div className="flex items-center gap-2 text-[11px] text-ink-3">
                  <Spinner className="h-3.5 w-3.5" />
                  等待画面…
                </div>
              ) : null}
            </article>
          )
        })}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="primary"
          onClick={handleGenerateAll}
          disabled={generation.isRunning || !configured || shots.length === 0}
          leftIcon={<Sparkles className="h-4 w-4" />}
        >
          {generation.isRunning ? '生成中…' : `生成全部（${shots.length}）`}
        </Button>
        <Button
          variant="secondary"
          onClick={generation.stop}
          disabled={!generation.isRunning}
          leftIcon={<Square className="h-3.5 w-3.5" />}
        >
          停止
        </Button>
        <Button
          variant="ghost"
          onClick={addShot}
          disabled={generation.isRunning || shots.length >= MAX_IMPORT_SHOTS}
          leftIcon={<Plus className="h-3.5 w-3.5" />}
        >
          添加镜头
        </Button>
        <span className="text-[11px] text-ink-3">最多 {MAX_IMPORT_SHOTS} 张</span>
      </div>
    </section>
  )
}
