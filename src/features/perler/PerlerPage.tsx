/** 拼豆页面：上传 → 调参 → 原图/拼豆对比 → 图纸与导出。 */
import { AlertTriangle, Loader2, X } from 'lucide-react'
import { useEffect } from 'react'
import { Spinner } from '@/components/ui'
import { cn } from '@/lib/cn'
import { CompareStage } from './components/CompareStage'
import { ExportDialog } from './components/ExportDialog'
import { PatternSheet } from './components/PatternSheet'
import { PerlerToolbar } from './components/PerlerToolbar'
import { ProjectLibraryDialog } from './components/ProjectLibraryDialog'
import { SettingsPanel } from './components/SettingsPanel'
import { UploadDropzone } from './components/UploadDropzone'
import { disposePerlerStore, usePerlerStore } from './usePerlerStore'

const VIEWS = [
  { id: 'compare', label: '对比' },
  { id: 'beads', label: '拼豆' },
  { id: 'pattern', label: '图纸' },
] as const

function StageTabs() {
  const view = usePerlerStore((state) => state.view)
  const setView = usePerlerStore((state) => state.setView)
  const result = usePerlerStore((state) => state.result)

  return (
    <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-line bg-panel/40 px-3 py-1.5">
      <div className="flex items-center gap-1" role="tablist" aria-label="预览视图">
        {VIEWS.map((item) => (
          <button
            key={item.id}
            id={`perler-tab-${item.id}`}
            type="button"
            role="tab"
            aria-selected={view === item.id}
            onClick={() => setView(item.id)}
            className={cn(
              'h-7 cursor-pointer rounded-md px-3 text-[11px] font-medium transition-colors',
              view === item.id ? 'bg-accent-soft text-accent' : 'text-ink-3 hover:bg-hover hover:text-ink',
            )}
          >
            {item.label}
          </button>
        ))}
      </div>
      {result ? (
        <p className="text-[11px] tabular-nums text-ink-3">
          {result.grid} × {result.grid} · {result.total} 颗 · {result.used.length} 色
        </p>
      ) : null}
    </div>
  )
}

function CenterSpinner({ label }: { label: string }) {
  return (
    <div className="flex h-full items-center justify-center gap-2 text-xs text-ink-3">
      <Spinner className="h-4 w-4" />
      {label}
    </div>
  )
}

export function PerlerPage() {
  const status = usePerlerStore((state) => state.status)
  const busy = usePerlerStore((state) => state.busy)
  const result = usePerlerStore((state) => state.result)
  const source = usePerlerStore((state) => state.source)
  const view = usePerlerStore((state) => state.view)
  const split = usePerlerStore((state) => state.split)
  const showHoles = usePerlerStore((state) => state.config.showBeadHoles)
  const cropScale = usePerlerStore((state) => state.config.cropScale)
  const error = usePerlerStore((state) => state.error)
  const init = usePerlerStore((state) => state.init)
  const upload = usePerlerStore((state) => state.upload)
  const setSplit = usePerlerStore((state) => state.setSplit)
  const clearError = usePerlerStore((state) => state.clearError)

  useEffect(() => {
    void init()
    const flush = () => disposePerlerStore()
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') disposePerlerStore()
    }
    window.addEventListener('pagehide', flush)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.removeEventListener('pagehide', flush)
      document.removeEventListener('visibilitychange', onVisibility)
      disposePerlerStore()
    }
  }, [init])

  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      const state = usePerlerStore.getState()
      if (state.libraryOpen || state.exportOpen) return
      if (state.status === 'idle' || state.status === 'restoring' || state.busy) return
      const file = Array.from(event.clipboardData?.files ?? []).find((item) => item.type.startsWith('image/'))
      if (!file) return
      event.preventDefault()
      void upload(file)
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [upload])

  const ready = Boolean(result && source)
  const restoring = status === 'idle' || status === 'restoring'

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden">
      <PerlerToolbar />

      {error ? (
        <div
          role="alert"
          className="flex shrink-0 items-center gap-2 border-b border-danger/30 bg-danger-soft px-3 py-1.5 text-[11px] text-danger"
        >
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          <span className="min-w-0 flex-1 truncate" title={error}>
            {error}
          </span>
          <button
            type="button"
            aria-label="关闭提示"
            onClick={clearError}
            className="cursor-pointer rounded p-0.5 transition-colors hover:bg-danger/15"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : null}

      {ready ? <StageTabs /> : null}

      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto lg:flex-row lg:overflow-hidden">
        <div
          role={ready ? 'tabpanel' : undefined}
          className="relative h-[430px] min-w-0 shrink-0 border-b border-line lg:h-auto lg:min-h-0 lg:flex-1 lg:border-b-0"
        >
          {restoring ? (
            <CenterSpinner label="恢复上次作品…" />
          ) : ready && source && result ? (
            view === 'pattern' ? (
              <PatternSheet result={result} />
            ) : (
              <CompareStage
                source={source}
                result={result}
                split={split}
                view={view === 'beads' ? 'beads' : 'compare'}
                showHoles={showHoles}
                cropScale={cropScale}
                onSplitChange={setSplit}
              />
            )
          ) : (
            <UploadDropzone busy={busy === 'upload'} onFile={(file) => void upload(file)} />
          )}

          {busy && ready ? (
            <div className="absolute inset-0 z-10 grid place-items-center bg-scrim/55 backdrop-blur-sm">
              <div className="flex items-center gap-2 rounded-xl border border-line bg-panel px-4 py-3 text-xs text-ink-2 shadow-paper">
                <Loader2 className="h-4 w-4 animate-spin text-accent" />
                {busy === 'upload' ? '正在处理新图片…' : '正在打开作品…'}
              </div>
            </div>
          ) : null}
        </div>

        <aside className="shrink-0 border-t border-line bg-panel/50 lg:min-h-0 lg:w-[360px] lg:overflow-y-auto lg:border-l lg:border-t-0">
          <SettingsPanel />
        </aside>
      </div>

      <ProjectLibraryDialog />
      <ExportDialog />
    </div>
  )
}
