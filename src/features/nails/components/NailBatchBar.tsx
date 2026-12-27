import { Download, Play, RefreshCw, Square } from 'lucide-react'
import { Badge, Button } from '@/components/ui'
import { batchProjects } from '@/lib/nail/batch'
import { useNailWorkflow } from '../useNailWorkflow'

export function NailBatchBar() {
  const draft = useNailWorkflow((state) => state.draft)
  const projects = useNailWorkflow((state) => state.projects)
  const running = useNailWorkflow((state) => state.running)
  const exporting = useNailWorkflow((state) => state.exporting)
  const batchProgress = useNailWorkflow((state) => state.batchProgress)
  const runBatchGroup = useNailWorkflow((state) => state.runBatchGroup)
  const exportBatchPackage = useNailWorkflow((state) => state.exportBatchPackage)
  const stop = useNailWorkflow((state) => state.stop)

  const batch = draft.batch
  if (!batch) return null

  const children = batchProjects(projects, batch.id)
  const totalPlans = children.reduce((sum, project) => sum + project.draft.plans.length, 0)
  const donePlans = children.reduce(
    (sum, project) => sum + project.draft.plans.filter((plan) => plan.status === 'done').length,
    0,
  )
  const allDone =
    children.length > 0 && children.every((project) => project.draft.plans.every((plan) => plan.status === 'done'))
  const exportReady =
    children.length > 0 &&
    children.every((project) =>
      project.draft.plans.filter((plan) => plan.selected).every((plan) => plan.status === 'done'),
    ) &&
    children.every((project) => project.draft.plans.some((plan) => plan.selected))
  const failedCount = children.reduce(
    (sum, project) => sum + project.draft.plans.filter((plan) => plan.status === 'error').length,
    0,
  )
  const activeProgress = batchProgress?.batchId === batch.id ? batchProgress : null
  const current = activeProgress?.current ?? 0
  const total = activeProgress?.total ?? batch.size

  return (
    <section className="rounded-2xl border border-accent/35 bg-accent-soft/35 p-3.5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-semibold text-ink">批次：{batch.name}</h2>
            <Badge tone={allDone ? 'success' : 'accent'}>
              {allDone ? `全部完成 ${children.length}/${batch.size}` : `${donePlans}/${totalPlans} 张完成`}
            </Badge>
            {activeProgress ? (
              <Badge tone="info">
                第 {Math.max(1, current)}/{total} 款
              </Badge>
            ) : null}
          </div>
          <p className="mt-1 text-[11px] text-ink-3">
            当前第 {batch.index + 1}/{batch.size} 款
            {draft.concept ? (
              <>
                {' '}
                · <span className="font-mono">{draft.concept.code}</span> · {draft.concept.name}
              </>
            ) : (
              ' · 已转为手动编辑'
            )}
            ；每款只是批次里的独立子项目，款式在批次内与历史都不重复。
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {failedCount > 0 && !running ? (
            <Button
              size="sm"
              variant="secondary"
              leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
              disabled={running}
              onClick={() => void runBatchGroup(batch.id, { onlyFailed: true })}
            >
              一键重试失败项 ({failedCount})
            </Button>
          ) : null}
          <Button
            size="sm"
            variant="primary"
            leftIcon={allDone ? <RefreshCw className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            loading={running}
            disabled={running || children.length === 0}
            onClick={() => void runBatchGroup(batch.id, { force: allDone })}
          >
            {running ? '整批生成中' : allDone ? '重新生成整批' : '生成整批'}
          </Button>
          {running ? (
            <Button
              size="sm"
              variant="ghost"
              className="h-8 w-8 px-0 text-danger hover:bg-danger-soft"
              aria-label="停止整批生成"
              title="停止生成"
              onClick={stop}
            >
              <Square className="h-3.5 w-3.5" />
            </Button>
          ) : null}
          <Button
            size="sm"
            variant="secondary"
            leftIcon={<Download className="h-3.5 w-3.5" />}
            loading={exporting}
            disabled={!exportReady || running}
            title={!exportReady ? '每款已选槽位都完成后才能导出整批' : undefined}
            onClick={() => void exportBatchPackage(batch.id)}
          >
            导出整批
          </Button>
        </div>
      </div>
    </section>
  )
}
