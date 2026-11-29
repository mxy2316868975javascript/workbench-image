import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'

export type BadgeTone = 'muted' | 'accent' | 'success' | 'warn' | 'danger'

const TONES: Record<BadgeTone, string> = {
  muted: 'bg-subtle text-ink-2',
  accent: 'bg-accent-soft text-accent',
  success: 'bg-success-soft text-success',
  warn: 'bg-warn-soft text-warn',
  danger: 'bg-danger-soft text-danger',
}

interface BadgeProps {
  tone?: BadgeTone
  children: ReactNode
}

export function Badge({ tone = 'muted', children }: BadgeProps) {
  return (
    <span className={cn('inline-flex items-center rounded-md px-1.5 py-0.5 text-[10px] font-medium', TONES[tone])}>
      {children}
    </span>
  )
}
