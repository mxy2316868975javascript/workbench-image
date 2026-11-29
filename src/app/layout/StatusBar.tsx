import { APP_NAME, APP_VERSION, BUILD_MODE } from '@/lib/env'
import { isConfigured, useSettingsStore } from '@/settings'
import { useAppStore } from '@/store/appStore'

export function StatusBar() {
  const resolvedTheme = useAppStore((state) => state.resolvedTheme)
  const model = useSettingsStore((state) => state.settings.model)
  const configured = useSettingsStore((state) => isConfigured(state.settings))

  return (
    <footer className="flex h-8 shrink-0 items-center justify-between border-t border-line bg-panel px-3 text-[11px] text-ink-3">
      <span>
        {APP_NAME} v{APP_VERSION}
      </span>
      <div className="flex items-center gap-3">
        <span className="max-w-44 truncate">{configured ? model : '未配置模型'}</span>
        <span>{BUILD_MODE}</span>
        <span>{resolvedTheme === 'dark' ? '深色' : '浅色'}</span>
      </div>
    </footer>
  )
}
