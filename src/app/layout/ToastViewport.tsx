import { AlertCircle, CheckCircle2, X } from 'lucide-react'
import { cn } from '@/lib/cn'
import { useActivityStore } from '@/store/activityStore'
import { useAppStore } from '@/store/appStore'

export function ToastViewport() {
  const toasts = useAppStore((state) => state.toasts)
  const dismissToast = useAppStore((state) => state.dismissToast)
  const activityOpen = useActivityStore((state) => state.open)

  return (
    <div
      className={cn(
        'pointer-events-none fixed right-4 z-60 flex w-80 flex-col gap-2',
        activityOpen ? 'bottom-[15.5rem]' : 'bottom-11',
      )}
    >
      {toasts.map((toast) => {
        const isError = toast.tone === 'error'
        return (
          <div
            key={toast.id}
            className={cn(
              'pointer-events-auto flex items-start gap-2.5 rounded-xl border bg-panel/95 px-3.5 py-2.5 text-xs shadow-paper backdrop-blur-md',
              isError ? 'border-danger/45' : 'border-success/40',
            )}
          >
            {isError ? (
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger" />
            ) : (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" />
            )}
            <span className="min-w-0 flex-1 break-words leading-5 text-ink">{toast.message}</span>
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              aria-label="关闭提示"
              className="cursor-pointer rounded p-0.5 text-ink-3 transition-colors hover:text-ink"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )
      })}
    </div>
  )
}
