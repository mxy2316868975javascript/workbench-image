import { Ban, Check, Circle, Loader2, Minus, TriangleAlert, X } from 'lucide-react'
import { motion } from 'motion/react'
import { cn } from '@/lib/cn'
import { Elapsed } from './Elapsed'
import { formatDuration, type LabNodeState, type LabSubstepStatus } from './model'

const SUBSTEP_ICON: Record<LabSubstepStatus, { icon: typeof Circle; className: string }> = {
  pending: { icon: Circle, className: 'text-ink-3' },
  running: { icon: Loader2, className: 'animate-spin text-accent' },
  success: { icon: Check, className: 'text-success' },
  warning: { icon: TriangleAlert, className: 'text-warn' },
  error: { icon: X, className: 'text-danger' },
  skipped: { icon: Minus, className: 'text-ink-3' },
  canceled: { icon: Ban, className: 'text-ink-3' },
}

export function InspectorTimeline({ node }: { node: LabNodeState }) {
  if (node.substeps.length === 0) {
    return <p className="text-[11px] text-ink-3">这个节点没有子步骤。</p>
  }

  return (
    <ol aria-live="polite" className="space-y-0">
      {node.substeps.map((substep, index) => {
        const meta = SUBSTEP_ICON[substep.status]
        const Icon = meta.icon
        const duration =
          substep.status === 'running'
            ? null
            : substep.startedAt !== null && substep.finishedAt !== null
              ? formatDuration(substep.finishedAt - substep.startedAt)
              : null
        const percent =
          substep.total !== null && substep.total > 0 && substep.done !== null
            ? Math.min(100, Math.round((substep.done / substep.total) * 100))
            : null
        const last = index === node.substeps.length - 1

        return (
          <motion.li
            key={substep.id}
            className={cn('relative flex gap-2.5', last ? 'pb-0' : 'pb-3')}
            initial={{ opacity: 0, y: 3 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.15, delay: index * 0.02, ease: 'easeOut' }}
          >
            {!last ? (
              <span aria-hidden className="absolute bottom-0 left-[9px] top-5 w-px bg-line">
                <motion.span
                  className="block w-px bg-success"
                  initial={false}
                  animate={{ height: substep.status === 'success' ? '100%' : '0%' }}
                  transition={{ duration: 0.3, ease: 'easeOut' }}
                />
              </span>
            ) : null}

            <span className="relative z-10 mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-line bg-panel">
              <motion.span
                key={substep.status}
                initial={{ opacity: 0, scale: 0.75 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.12, ease: 'easeOut' }}
                className="flex items-center justify-center"
              >
                <Icon className={cn('h-3 w-3', meta.className)} />
              </motion.span>
            </span>

            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <p
                  className={cn(
                    'text-[11px] font-medium',
                    substep.status === 'pending' ? 'text-ink-3' : 'text-ink-2',
                    substep.status === 'error' && 'text-danger',
                  )}
                >
                  {substep.label}
                </p>
                <span className="shrink-0 font-mono tabular-nums text-[10px] text-ink-3">
                  {substep.status === 'running' ? <Elapsed startedAt={substep.startedAt} /> : duration}
                </span>
              </div>

              {substep.total !== null && substep.total > 0 ? (
                <div className="mt-1 flex items-center gap-2">
                  <span className="block h-1 flex-1 overflow-hidden rounded-full bg-subtle">
                    <span
                      className="block h-full rounded-full bg-accent transition-[width] duration-300 ease-out"
                      style={{ width: `${percent ?? 0}%` }}
                    />
                  </span>
                  <span className="shrink-0 font-mono tabular-nums text-[10px] text-ink-3">
                    {substep.done ?? 0}/{substep.total}
                  </span>
                </div>
              ) : null}

              {substep.detail ? (
                <p
                  className={cn(
                    'mt-0.5 whitespace-pre-wrap break-words text-[10px] leading-4',
                    substep.status === 'error' ? 'text-danger' : 'text-ink-3',
                  )}
                >
                  {substep.detail}
                </p>
              ) : null}
            </div>
          </motion.li>
        )
      })}
    </ol>
  )
}
