import type { ButtonHTMLAttributes } from 'react'
import { cn } from '@/lib/cn'

export interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  label: string
  active?: boolean
  size?: 'sm' | 'md'
}

export function IconButton({
  label,
  active = false,
  size = 'md',
  className,
  type = 'button',
  children,
  ...props
}: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={cn(
        'inline-flex cursor-pointer items-center justify-center rounded-lg border transition-colors',
        size === 'md' ? 'h-9 w-9' : 'h-7 w-8',
        active ? 'border-accent/40 bg-accent-soft text-accent' : 'border-line text-ink-2 hover:bg-hover hover:text-ink',
        className,
      )}
      {...props}
    >
      {children}
    </button>
  )
}
