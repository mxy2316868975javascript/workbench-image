import { ChevronDown } from 'lucide-react'
import type { ComponentProps } from 'react'
import { cn } from '@/lib/cn'

export function Select({ className, children, ...props }: ComponentProps<'select'>) {
  return (
    <div className="relative inline-flex w-full items-center">
      <select
        className={cn(
          'h-9 w-full appearance-none rounded-lg border border-line bg-bg/80 pl-3 pr-8 text-[13px] text-ink outline-none transition-all focus:border-accent focus:ring-2 focus:ring-accent/20 disabled:cursor-not-allowed disabled:opacity-50',
          className,
        )}
        {...props}
      >
        {children}
      </select>
      <ChevronDown aria-hidden="true" className="pointer-events-none absolute right-2.5 h-3.5 w-3.5 text-ink-3" />
    </div>
  )
}
