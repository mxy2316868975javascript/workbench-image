import { motion, useReducedMotion } from 'motion/react'
import { cn } from '@/lib/cn'
import type { LabNodeStatus } from './model'
import { LAB_STATUS_META } from './status'

/** running 快脉冲、ready 慢呼吸；其余状态静态，reduced-motion 全部静态。 */
export function StatusDot({ status, className }: { status: LabNodeStatus; className?: string }) {
  const reduced = useReducedMotion() === true
  const dot = LAB_STATUS_META[status].dot

  if (reduced || (status !== 'running' && status !== 'ready')) {
    return <span aria-hidden className={cn('h-1.5 w-1.5 shrink-0 rounded-full', dot, className)} />
  }

  const running = status === 'running'
  return (
    <motion.span
      aria-hidden
      className={cn('h-1.5 w-1.5 shrink-0 rounded-full', dot, className)}
      animate={
        running
          ? { opacity: [0.55, 1, 0.55], scale: [0.9, 1.15, 0.9] }
          : { opacity: [0.45, 0.9, 0.45], scale: [1, 1.06, 1] }
      }
      transition={{ duration: running ? 2 : 2.8, repeat: Number.POSITIVE_INFINITY, ease: 'easeInOut' }}
    />
  )
}
