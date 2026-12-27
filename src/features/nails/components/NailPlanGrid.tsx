import { Play, RefreshCw, Square } from 'lucide-react'
import { Badge, Button } from '@/components/ui'
import { cn } from '@/lib/cn'
import type { NailPlanStatus } from '@/lib/nail/types'
import { useNailWorkflow } from '../useNailWorkflow'

const STATUS: Record<NailPlanStatus, { label: string; tone: 'muted' | 'accent' | 'success' | 'danger' }> = {
  pending: { label: '待生成', tone: 'muted' },
  generating: { label: '生成中', tone: 'accent' },
  done: { label: '已完成', tone: 'success' },
  error: { label: '失败', tone: 'danger' },
}

export function NailPlanGrid() {
  const draft = useNailWorkflow((state) => state.draft)
  const running = useNailWorkflow((state) => state.running)
  const runBatch = useNailWorkflow((state) => state.runBatch)
  const generateSlot = useNailWorkflow((state) => state.generateSlot)
  const stop = useNailWorkflow((state) => state.stop)
  const togglePlanSelected = useNailWorkflow((state) => state.togglePlanSelected)
  const selectAllPlans = useNailWorkflow((state) => state.selectAllPlans)

  const plans = draft.plans
  const allDone = plans.length > 0 && plans.every((plan) => plan.status === 'done')
  const allSelected = plans.length > 0 && plans.every((plan) => plan.selected)
  const doneCount = plans.filter((plan) => plan.status === 'done').length
  const failedCount = plans.filter((plan) => plan.status === 'error').length

  return (
    <section className="rounded-2xl border border-line bg-panel/70 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold text-ink">生成计划</h2>
            <Badge tone="muted">
              {doneCount} / {plans.length} 已完成
            </Badge>
          </div>
          <p className="mt-0.5 text-[11px] text-ink-3">
            AI 负责照片类画面；尺寸卡、步骤卡、清单卡、规格卡由 Canvas
            合成，文字不会交给图片模型。素材全部可选，不传时按规格文字生成概念款。
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {failedCount > 0 && !running ? (
            <Button
              size="sm"
              variant="secondary"
              leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
              disabled={running}
              onClick={() => void runBatch({ onlyFailed: true })}
            >
              一键重试失败项 ({failedCount})
            </Button>
          ) : null}
          <Button
            size="sm"
            variant="primary"
            leftIcon={allDone ? <RefreshCw className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            loading={running}
            disabled={running || plans.length === 0}
            onClick={() => void runBatch({ force: allDone })}
          >
            {running ? '生成中' : allDone ? '重新生成全部' : '生成全部'}
          </Button>
          {running ? (
            <Button
              size="sm"
              variant="ghost"
              className="h-8 w-8 px-0 text-danger hover:bg-danger-soft"
              aria-label="停止生成"
              title="停止生成"
              onClick={stop}
            >
              <Square className="h-3.5 w-3.5" />
            </Button>
          ) : null}
        </div>
      </div>

      <div className="mt-3 flex items-center gap-2 border-b border-line pb-2">
        <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-ink-2">
          <input
            type="checkbox"
            checked={allSelected}
            disabled={running || plans.length === 0}
            onChange={(event) => selectAllPlans(event.target.checked)}
          />
          全选导出
        </label>
      </div>

      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        {plans.map((plan) => {
          const status = STATUS[plan.status]
          const selected = plan.selected
          return (
            <div
              key={plan.slot}
              className={cn(
                'rounded-xl border p-3 transition-colors',
                selected ? 'border-line bg-bg/50' : 'border-line/60 bg-transparent opacity-70',
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <label className="flex min-w-0 cursor-pointer items-start gap-2">
                  <input
                    type="checkbox"
                    checked={plan.selected}
                    disabled={running}
                    className="mt-0.5"
                    onChange={() => togglePlanSelected(plan.slot)}
                  />
                  <span className="min-w-0">
                    <span className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[12px] font-medium text-ink">{plan.title}</span>
                      <Badge tone={plan.kind === 'ai' ? 'info' : 'muted'}>
                        {plan.kind === 'ai' ? 'AI 生图' : 'Canvas 合成'}
                      </Badge>
                    </span>
                    <span className="mt-1 block text-[10px] text-ink-3">
                      {plan.width} × {plan.height} · {plan.slot}
                    </span>
                  </span>
                </label>
                <Badge tone={status.tone}>{status.label}</Badge>
              </div>

              <div className="mt-2 flex items-center justify-between gap-2">
                <details className="min-w-0 flex-1 text-[10px] text-ink-3">
                  <summary className="cursor-pointer select-none">查看提示词</summary>
                  <pre className="mt-1 max-h-32 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-bg/60 p-2 font-sans text-[10px] leading-4 text-ink-2">
                    {plan.prompt || 'Canvas 合成卡：文字、尺寸和步骤由程序绘制，不进入图片模型。'}
                  </pre>
                </details>
                <Button
                  size="sm"
                  variant="ghost"
                  className="shrink-0"
                  leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
                  loading={plan.status === 'generating'}
                  disabled={running}
                  onClick={() => void generateSlot(plan.slot)}
                >
                  {plan.status === 'done' ? '重新生成' : plan.status === 'error' ? '重试' : '生成'}
                </Button>
              </div>
              {plan.error ? (
                <p className="mt-2 rounded-lg border border-danger/30 bg-danger-soft/50 px-2 py-1.5 text-[10px] leading-4 text-danger">
                  {plan.error}
                </p>
              ) : null}
            </div>
          )
        })}
      </div>
    </section>
  )
}
