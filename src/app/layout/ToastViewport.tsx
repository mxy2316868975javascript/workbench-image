import { X } from 'lucide-react'
import { cn } from '@/lib/cn'
import { useActivityStore } from '@/store/activityStore'
import { useAppStore } from '@/store/appStore'

export function ToastViewport() {
  const toasts = useAppStore((state) => state.toasts)
  const dismissToast = useAppStore((state) => state.dismissToast)
  // 日志面板展开时把它顶上去，避免压住刚写进来的记录
  const activityOpen = useActivityStore((state) => state.open)

  return (
    <div
      className={cn(
        'pointer-events-none fixed right-4 z-60 flex w-80 flex-col gap-2',
        activityOpen ? 'bottom-[17rem]' : 'bottom-12',
      )}
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className={cn(
            'pointer-events-auto flex items-start gap-2 rounded-lg border bg-panel px-3 py-2 text-xs shadow-paper',
            toast.tone === 'error' ? 'border-danger/40' : 'border-success/40',
          )}
        >
          <span
            className={cn(
              'min-w-0 flex-1 break-words leading-5',
              toast.tone === 'error' ? 'text-danger' : 'text-success',
            )}
          >
            {toast.message}
          </span>
          <button
            type="button"
            onClick={() => dismissToast(toast.id)}
            aria-label="关闭提示"
            className="cursor-pointer rounded p-0.5 text-ink-3 transition-colors hover:text-ink"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
    </div>
  )
}
