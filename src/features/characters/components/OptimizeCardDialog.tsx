import { Sparkles } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Badge, Button, Modal, Spinner } from '@/components/ui'
import {
  buildOptimizePatch,
  CHARACTER_COLOR_ROLE_LABELS,
  type CharacterDraft,
  type CharacterOptimizePatch,
  type CharacterOptimizeResult,
  optimizeCharacter,
} from '@/lib/characters'
import { ENDPOINTS } from '@/lib/endpoints'
import { messageOf } from '@/lib/errors'

type BlockKey = 'persona' | 'palette' | 'expressions' | 'poses'

const BLOCK_LABELS: Record<BlockKey, string> = {
  persona: '人格与内容边界',
  palette: '配色角色',
  expressions: '表情槽位',
  poses: '动作槽位',
}

interface OptimizeReference {
  id: string
  label: string
  dataUrl: string
}

interface OptimizeCardDialogProps {
  draft: CharacterDraft
  references: OptimizeReference[]
  onApply: (patch: CharacterOptimizePatch) => void
  onClose: () => void
}

export function OptimizeCardDialog({ draft, references, onApply, onClose }: OptimizeCardDialogProps) {
  const [overwrite, setOverwrite] = useState(false)
  const [running, setRunning] = useState(false)
  const [result, setResult] = useState<CharacterOptimizeResult | null>(null)
  const [patch, setPatch] = useState<CharacterOptimizePatch | null>(null)
  const [selected, setSelected] = useState<Set<BlockKey>>(new Set())
  const [error, setError] = useState<string | null>(null)
  const controllerRef = useRef<AbortController | null>(null)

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
    setResult(null)
    setPatch(null)
    setSelected(new Set())

    try {
      const data = await optimizeCharacter(
        {
          draft,
          referenceImages: references.slice(0, 3).map((item) => item.dataUrl),
          overwrite,
        },
        {
          endpoint: { baseUrl: ENDPOINTS.text.baseUrl, apiKey: ENDPOINTS.text.apiKey },
          model: ENDPOINTS.text.model,
          signal: controller.signal,
        },
      )
      if (controller.signal.aborted) return

      const nextPatch = buildOptimizePatch(draft, data, overwrite)
      setResult(data)
      setPatch(nextPatch)
      setSelected(new Set(Object.keys(nextPatch) as BlockKey[]))
      if (Object.keys(nextPatch).length === 0) {
        setError('这次没有可应用的改动。已有内容都完整时，可以勾选「覆盖已有内容」重新生成。')
      }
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

  const toggleBlock = (key: BlockKey) => {
    setSelected((previous) => {
      const next = new Set(previous)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  const apply = () => {
    if (!patch) return
    const next: CharacterOptimizePatch = {}
    for (const key of selected) {
      if (key === 'persona' && patch.persona) next.persona = patch.persona
      if (key === 'palette' && patch.palette) next.palette = patch.palette
      if (key === 'expressions' && patch.expressions) next.expressions = patch.expressions
      if (key === 'poses' && patch.poses) next.poses = patch.poses
    }
    onApply(next)
    onClose()
  }

  const patchKeys = patch ? (Object.keys(patch) as BlockKey[]) : []
  const hasPatch = patchKeys.length > 0

  return (
    <Modal
      open
      title="AI 优化角色卡"
      description="读现有设定和参考图，补全人格、配色角色、表情与动作；应用后仍需手动保存。"
      onClose={running ? stop : onClose}
      closeDisabled={running}
      widthClassName="max-w-2xl"
      footer={
        running ? (
          <Button variant="secondary" onClick={stop}>
            停止
          </Button>
        ) : (
          <>
            <Button variant="ghost" onClick={onClose}>
              取消
            </Button>
            <Button
              variant="primary"
              onClick={() => void (hasPatch ? apply() : run())}
              disabled={hasPatch ? selected.size === 0 : false}
              leftIcon={<Sparkles className="h-4 w-4" />}
            >
              {hasPatch ? '应用选中' : result || error ? '重新生成' : '开始优化'}
            </Button>
          </>
        )
      }
    >
      <div className="space-y-4">
        <label className="flex cursor-pointer items-start gap-2 rounded-xl border border-line bg-bg/40 px-3 py-2.5">
          <input
            type="checkbox"
            checked={overwrite}
            onChange={(event) => {
              setOverwrite(event.target.checked)
              setResult(null)
              setPatch(null)
              setError(null)
              setSelected(new Set())
            }}
            disabled={running}
            className="mt-0.5"
          />
          <span className="text-xs text-ink-2">
            <span className="font-medium text-ink">覆盖已有内容</span>
            <span className="ml-1 text-ink-3">
              默认只补空缺；勾选后会重写 persona、配色和表情/动作，现有视觉锚点仍会保留。
            </span>
          </span>
        </label>

        {references.length > 0 ? (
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
        ) : (
          <p className="text-xs text-ink-3">没有封面或参考图，将只根据现有文字设定优化。</p>
        )}

        {running ? (
          <div className="flex items-center gap-2 rounded-xl border border-dashed border-accent/40 bg-accent-soft/30 px-3 py-6 text-xs text-accent">
            <Spinner className="h-4 w-4" />
            正在优化，完成后可以逐块预览再应用。
          </div>
        ) : null}

        {error ? (
          <p role="alert" className="rounded-xl border border-warn/35 bg-warn-soft px-3 py-2 text-xs text-warn">
            {error}
          </p>
        ) : null}

        {patch && patchKeys.length > 0 ? (
          <div className="space-y-3">
            <p className="text-xs text-ink-3">勾选要应用的区块；应用后可以继续手动修改。</p>
            {patchKeys.map((key) => (
              <label key={key} className="block cursor-pointer space-y-2 rounded-xl border border-line bg-bg/40 p-3">
                <span className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={selected.has(key)}
                    onChange={() => toggleBlock(key)}
                    disabled={running}
                  />
                  <span className="text-xs font-medium text-ink">{BLOCK_LABELS[key]}</span>
                </span>
                <div className="space-y-1.5 pl-5 text-xs text-ink-2">
                  {key === 'persona' && patch.persona ? (
                    <>
                      {patch.persona.personality ? <p>性格：{patch.persona.personality}</p> : null}
                      {patch.persona.voice ? <p>语气：{patch.persona.voice}</p> : null}
                      {patch.persona.background ? <p>身份与世界观：{patch.persona.background}</p> : null}
                      {patch.persona.boundaries.length > 0 ? (
                        <p>内容边界：{patch.persona.boundaries.join('；')}</p>
                      ) : null}
                    </>
                  ) : null}

                  {key === 'palette' && patch.palette ? (
                    <div className="flex flex-wrap gap-2">
                      {patch.palette.map((color) => (
                        <span
                          key={color.id}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-panel px-2 py-1"
                        >
                          <span
                            className="h-3.5 w-3.5 rounded-full border border-line"
                            style={{ backgroundColor: color.hex }}
                          />
                          <span>
                            {color.name} · {CHARACTER_COLOR_ROLE_LABELS[color.role]}
                          </span>
                          <code className="font-mono text-[10px] text-ink-3">{color.hex}</code>
                        </span>
                      ))}
                    </div>
                  ) : null}

                  {key === 'expressions' && patch.expressions ? (
                    <ul className="space-y-1">
                      {patch.expressions.map((item) => (
                        <li key={item.id}>
                          <span className="font-medium text-ink">{item.name}</span>
                          {item.description ? `：${item.description}` : ''}
                        </li>
                      ))}
                    </ul>
                  ) : null}

                  {key === 'poses' && patch.poses ? (
                    <ul className="space-y-1">
                      {patch.poses.map((item) => (
                        <li key={item.id}>
                          <span className="font-medium text-ink">{item.name}</span>
                          {item.description ? `：${item.description}` : ''}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              </label>
            ))}
          </div>
        ) : null}

        {result && result.suggestions.length > 0 ? (
          <div className="rounded-xl border border-line bg-bg/40 p-3">
            <p className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-ink">
              <Badge tone="accent">建议</Badge>
            </p>
            <ul className="list-disc space-y-1 pl-5 text-xs text-ink-2">
              {result.suggestions.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
        ) : null}

        <p className="text-[11px] text-ink-3">
          提示：AI 只补人设和资产描述，不会生成表情/动作图片；图片仍需上传或从参考图里挑。
        </p>
      </div>
    </Modal>
  )
}
