import { Gauge } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Badge, Button, Field, Input, Modal, Select, Spinner } from '@/components/ui'
import {
  type CalibrateDeps,
  type CalibrateGenerateInput,
  type CalibrateResult,
  type CalibrateScore,
  type CalibrateScoreInput,
  type CalibrateTrial,
  type CharacterDraft,
  type CharacterRepairResult,
  calibrateCharacter,
  DEFAULT_CALIBRATE_ROUNDS,
  DEFAULT_CALIBRATE_THRESHOLD,
  repairCard,
} from '@/lib/characters'
import { scoreImage } from '@/lib/consistency'
import { ENDPOINTS } from '@/lib/endpoints'
import { messageOf } from '@/lib/errors'
import { blobToDataUrl } from '@/lib/image-data'
import { imageToDataUrl, streamImage } from '@/lib/openai'
import { IMAGE_CONNECT_TIMEOUT_MS, IMAGE_IDLE_TIMEOUT_MS } from '@/lib/openai/timeouts'

const ROUND_OPTIONS = [1, 2, 3, 4]

/** 试拍出图：与 useShotGeneration 的请求体保持一致，取 completed 事件里的图。 */
async function generateTrial(input: CalibrateGenerateInput): Promise<string> {
  const endpoint = { baseUrl: ENDPOINTS.image.baseUrl, apiKey: ENDPOINTS.image.apiKey }
  const references = input.referenceImages.map((dataUrl, index) => ({
    dataUrl,
    name: `calibrate-reference-${index + 1}.webp`,
  }))

  for await (const event of streamImage(
    endpoint,
    {
      model: ENDPOINTS.image.model.trim(),
      prompt: input.prompt,
      size: input.size,
      n: 1,
      referenceImages: references.length > 0 ? references : undefined,
      referenceMode: ENDPOINTS.image.refMode,
      inputFidelity: references.length > 0 && ENDPOINTS.image.refMode === 'edits' ? 'high' : undefined,
      negativePrompt: input.negativePrompt || undefined,
      extra: { response_format: 'b64_json' },
    },
    { signal: input.signal, connectTimeoutMs: IMAGE_CONNECT_TIMEOUT_MS, idleTimeoutMs: IMAGE_IDLE_TIMEOUT_MS },
  )) {
    if (event.type !== 'completed') continue
    const url = imageToDataUrl(event.image)
    if (!url) throw new Error('出图结果没有可用图片')
    if (url.startsWith('data:')) return url
    // 部分中转只返回 http 链接；评分需要 data URL。
    const response = await fetch(url, { signal: input.signal })
    if (!response.ok) throw new Error(`下载试拍图失败：HTTP ${response.status}`)
    return blobToDataUrl(await response.blob())
  }

  throw new Error('出图流结束但没有返回图片')
}

async function scoreTrial(input: CalibrateScoreInput): Promise<CalibrateScore | null> {
  const scored = await scoreImage(
    { baseUrl: ENDPOINTS.text.baseUrl, apiKey: ENDPOINTS.text.apiKey },
    ENDPOINTS.text.model,
    input.referenceImages,
    input.candidate,
    input.signal,
  )
  if (!scored) return null
  return { score: scored.score, issues: scored.issues }
}

async function repairTrial(input: {
  draft: CharacterDraft
  issues: string[]
  referenceImages: string[]
  signal?: AbortSignal
}): Promise<CharacterRepairResult> {
  return repairCard(
    { draft: input.draft, issues: input.issues, referenceImages: input.referenceImages },
    {
      endpoint: { baseUrl: ENDPOINTS.text.baseUrl, apiKey: ENDPOINTS.text.apiKey },
      model: ENDPOINTS.text.model,
      signal: input.signal,
    },
  )
}

const DEPS: CalibrateDeps = {
  generate: generateTrial,
  score: scoreTrial,
  repair: repairTrial,
}

interface CalibrateReference {
  id: string
  label: string
  dataUrl: string
}

interface CalibrateDialogProps {
  draft: CharacterDraft
  references: CalibrateReference[]
  onApply: (draft: CharacterDraft) => void
  onClose: () => void
}

function scoreTone(score: number, threshold: number): 'success' | 'warn' {
  return score >= threshold ? 'success' : 'warn'
}

export function CalibrateDialog({ draft, references, onApply, onClose }: CalibrateDialogProps) {
  const [threshold, setThreshold] = useState(DEFAULT_CALIBRATE_THRESHOLD)
  const [maxRounds, setMaxRounds] = useState(DEFAULT_CALIBRATE_ROUNDS)
  const [running, setRunning] = useState(false)
  const [rounds, setRounds] = useState<CalibrateTrial[]>([])
  const [result, setResult] = useState<CalibrateResult | null>(null)
  const [applied, setApplied] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const controllerRef = useRef<AbortController | null>(null)
  // 应用是整卡覆盖，撤销要能回到打开对话框时的状态。
  const baseline = useRef(draft)

  useEffect(
    () => () => {
      controllerRef.current?.abort()
    },
    [],
  )

  const run = async () => {
    controllerRef.current?.abort()
    const controller = new AbortController()
    controllerRef.current = controller
    setRunning(true)
    setError(null)
    setRounds([])
    setResult(null)
    setApplied(false)

    try {
      const outcome = await calibrateCharacter(
        {
          draft: baseline.current,
          referenceImages: references.map((item) => item.dataUrl),
          threshold,
          maxRounds,
          signal: controller.signal,
          onRound: (trial) => {
            if (!controller.signal.aborted) setRounds((previous) => [...previous, trial])
          },
        },
        DEPS,
      )
      if (controller.signal.aborted) return
      setRounds(outcome.rounds)
      setResult(outcome)
    } catch (cause) {
      if (!controller.signal.aborted) setError(messageOf(cause))
    } finally {
      if (!controller.signal.aborted) setRunning(false)
    }
  }

  const stop = () => {
    controllerRef.current?.abort()
    setRunning(false)
  }

  const applyBest = () => {
    if (!result) return
    onApply(result.best.draft)
    setApplied(true)
  }

  const undo = () => {
    onApply(baseline.current)
    setApplied(false)
  }

  const bestRound = result?.best.round ?? null
  const footer = running ? (
    <Button variant="secondary" onClick={stop}>
      停止
    </Button>
  ) : applied ? (
    <>
      <Button variant="ghost" onClick={undo}>
        撤销并恢复
      </Button>
      <Button variant="primary" onClick={onClose}>
        完成
      </Button>
    </>
  ) : result ? (
    <>
      <Button variant="ghost" onClick={onClose}>
        取消
      </Button>
      <Button variant="secondary" onClick={() => void run()}>
        重新校准
      </Button>
      <Button variant="primary" onClick={applyBest}>
        应用第 {result.best.round} 轮
      </Button>
    </>
  ) : (
    <>
      <Button variant="ghost" onClick={onClose}>
        取消
      </Button>
      <Button variant="primary" onClick={() => void run()} leftIcon={<Gauge className="h-4 w-4" />}>
        开始校准
      </Button>
    </>
  )

  return (
    <Modal
      open
      title="试拍校准角色卡"
      description="反复试拍并对照参考图评分，分数不够就改卡重拍；应用后仍需手动保存。"
      onClose={running ? stop : onClose}
      closeDisabled={running}
      widthClassName="max-w-2xl"
      footer={footer}
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-ink-3">参考图 {Math.min(3, references.length)} 张</span>
          {references.slice(0, 3).map((item) => (
            <img
              key={item.id}
              src={item.dataUrl}
              alt={item.label}
              className="h-12 w-12 rounded-lg border border-line object-cover"
            />
          ))}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="达标分数">
            <Input
              type="number"
              min={0}
              max={100}
              value={threshold}
              disabled={running}
              onChange={(event) => setThreshold(Number(event.target.value))}
            />
          </Field>
          <Field label="最多试拍轮数">
            <Select
              value={String(maxRounds)}
              disabled={running}
              onChange={(event) => setMaxRounds(Number(event.target.value))}
            >
              {ROUND_OPTIONS.map((value) => (
                <option key={value} value={value}>
                  {value} 轮
                </option>
              ))}
            </Select>
          </Field>
        </div>

        <p className="rounded-xl border border-line bg-bg/40 px-3 py-2 text-[11px] leading-relaxed text-ink-3">
          校准用「画风 + 角色卡 + 画面」拼接的提示词试拍，验证的是卡片字段能否描述出这个角色。 full
          模式镜头按原文发送提示词，效果不受这里影响。
        </p>

        {running ? (
          <div className="flex items-center gap-2 rounded-xl border border-dashed border-accent/40 bg-accent-soft/30 px-3 py-3 text-xs text-accent">
            <Spinner className="h-4 w-4" />
            正在第 {rounds.length + 1} 轮试拍，出图和评分都需要等待。
          </div>
        ) : null}

        {error ? (
          <p role="alert" className="rounded-xl border border-warn/35 bg-warn-soft px-3 py-2 text-xs text-warn">
            {error}
          </p>
        ) : null}

        {rounds.length > 0 ? (
          <ul className="space-y-3">
            {rounds.map((trial) => (
              <li
                key={trial.round}
                className="flex gap-3 rounded-xl border border-line bg-bg/40 p-3"
                data-best={trial.round === bestRound ? 'true' : undefined}
              >
                <img
                  src={trial.imageUrl}
                  alt={`第 ${trial.round} 轮试拍`}
                  className="h-32 w-24 shrink-0 rounded-lg border border-line object-cover"
                />
                <div className="min-w-0 space-y-1.5 text-xs text-ink-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-ink">第 {trial.round} 轮</span>
                    <Badge tone={scoreTone(trial.score, threshold)}>{trial.score} 分</Badge>
                    {trial.round === bestRound ? <Badge tone="accent">最高分</Badge> : null}
                    {trial.score >= threshold ? <Badge tone="success">达标</Badge> : null}
                  </div>
                  <p className="text-ink-3">
                    {trial.reason ? `本轮改动：${trial.reason}` : '基准轮：直接用当前卡试拍'}
                  </p>
                  {trial.issues.length > 0 ? (
                    <ul className="list-disc space-y-1 pl-4">
                      {trial.issues.map((issue) => (
                        <li key={issue}>{issue}</li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-ink-3">评分没有列出具体差异。</p>
                  )}
                </div>
              </li>
            ))}
          </ul>
        ) : null}

        {result && !running ? (
          <p className="text-xs text-ink-2">
            {result.accepted
              ? `第 ${result.best.round} 轮达到 ${threshold} 分，可以用它的设定。`
              : `${result.rounds.length} 轮都没到 ${threshold} 分，最高是第 ${result.best.round} 轮的 ${result.best.score} 分；可以调低达标分数或补参考图重试。`}
          </p>
        ) : null}

        {applied ? (
          <p className="rounded-xl border border-success/35 bg-success-soft px-3 py-2 text-xs text-success">
            已把第 {result?.best.round ?? 0} 轮的设定应用回角色卡，还没保存。点「撤销并恢复」可以回到校准前的卡。
          </p>
        ) : null}
      </div>
    </Modal>
  )
}
