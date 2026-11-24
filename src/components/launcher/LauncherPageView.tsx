/** 全屏占位页面：覆盖主区域，保留顶栏与日志栏，返回后原工作区状态不变 */
import { useEffect } from 'react'
import { ArrowLeft, Construction } from 'lucide-react'
import { hasOpenModal } from '../overlay'
import { Badge, Button } from '../ui'
import { findLauncherPage, type LauncherPageId } from './pages'

interface LauncherPageViewProps {
  page: LauncherPageId
  onBack: () => void
  /** 悬浮菜单展开时让出 Esc */
  escapeDisabled?: boolean
}

export function LauncherPageView({ page, onBack, escapeDisabled = false }: LauncherPageViewProps) {
  const config = findLauncherPage(page)

  useEffect(() => {
    if (escapeDisabled) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || hasOpenModal()) return
      onBack()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [escapeDisabled, onBack])

  if (!config) return null
  const Icon = config.icon

  return (
    <section className="absolute inset-0 z-20 flex flex-col overflow-y-auto bg-bg" aria-label={config.title}>
      <div className="flex shrink-0 items-center gap-2 px-4 py-2.5">
        <button
          type="button"
          onClick={onBack}
          title="返回 (Esc)"
          aria-label="返回"
          className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-ink-2 transition-colors hover:bg-hover hover:text-ink"
        >
          <ArrowLeft className="h-4 w-4" />
        </button>
        <span className="text-[13px] font-medium text-ink">{config.title}</span>
        <Badge tone="muted">占位页面</Badge>
      </div>

      <div className="flex flex-1 flex-col items-center justify-center gap-4 px-6 pb-16 text-center">
        <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-accent-soft text-accent">
          <Icon className="h-8 w-8" />
        </div>
        <div>
          <h2 className="text-lg font-semibold text-ink">{config.title}</h2>
          <p className="mt-1.5 max-w-md text-xs leading-relaxed text-ink-2">{config.description}</p>
        </div>
        <div className="flex items-center gap-1.5 text-[11px] text-ink-2">
          <Construction className="h-3.5 w-3.5" /> 页面内容待补充
        </div>
        <Button variant="default" size="sm" onClick={onBack} className="mt-1">
          返回工作台
        </Button>
      </div>
    </section>
  )
}
