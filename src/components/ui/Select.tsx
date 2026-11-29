import type { ComponentProps } from 'react'
import { cn } from '@/lib/cn'

export function Select({ className, children, ...props }: ComponentProps<'select'>) {
  return (
    <select
      className={cn(
        'h-9 w-full rounded-lg border border-line bg-panel px-2.5 text-[13px] text-ink outline-none transition-colors focus:border-accent',
        className,
      )}
      {...props}
    >
      {children}
    </select>
  )
}
