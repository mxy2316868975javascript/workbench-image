import { Check, Download } from 'lucide-react'
import { Badge, Button } from '@/components/ui'
import { useNailWorkflow } from '../useNailWorkflow'

export function NailExportPanel() {
  const draft = useNailWorkflow((state) => state.draft)
  const running = useNailWorkflow((state) => state.running)
  const exporting = useNailWorkflow((state) => state.exporting)
  const exportPackage = useNailWorkflow((state) => state.exportPackage)
  const selectAllPlans = useNailWorkflow((state) => state.selectAllPlans)

  const selected = draft.plans.filter((plan) => plan.selected)
  const doneSelected = selected.filter((plan) => plan.status === 'done')
  const allSelectedDone = selected.length > 0 && doneSelected.length === selected.length
  const canExport = allSelectedDone && !running && !exporting

  return (
    <section className="rounded-2xl border border-line bg-panel/70 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold text-ink">导出交付</h2>
            <Badge tone={allSelectedDone ? 'success' : 'muted'}>
              已选 {doneSelected.length} / {selected.length} 完成
            </Badge>
          </div>
          <p className="mt-0.5 text-[11px] text-ink-3">
            {draft.mode === 'listing'
              ? '导出图片、listing.md、manifest.json 和 spec.json。'
              : '导出预览图、spec.json 和 manifest.json。'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <Button size="sm" variant="ghost" disabled={running} onClick={() => selectAllPlans(true)}>
            全选
          </Button>
          <Button size="sm" variant="ghost" disabled={running} onClick={() => selectAllPlans(false)}>
            取消全选
          </Button>
          <Button
            size="sm"
            variant="primary"
            leftIcon={<Download className="h-3.5 w-3.5" />}
            loading={exporting}
            disabled={!canExport}
            title={!allSelectedDone ? '已选图片里有未完成的，先生成再导出' : undefined}
            onClick={() => void exportPackage()}
          >
            导出 ZIP
          </Button>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2 text-[10px] text-ink-3">
        <span className="inline-flex items-center gap-1">
          <Check className="h-3 w-3 text-success" />
          {draft.mode === 'listing'
            ? 'listing/01-hero.png · listing/02-full-set.png · …'
            : 'preview/01-preview-full.png · preview/02-preview-close.png · …'}
        </span>
        <span>·</span>
        <span>manifest.json</span>
        <span>·</span>
        <span>spec.json</span>
        {draft.mode === 'listing' ? (
          <>
            <span>·</span>
            <span>listing.md</span>
          </>
        ) : null}
      </div>
    </section>
  )
}
