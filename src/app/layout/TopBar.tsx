import { Image as ImageIcon, Info, Moon, Settings, Sun, SunMoon } from 'lucide-react'
import { Link, NavLink } from 'react-router-dom'
import { IconButton } from '@/components/ui'
import { cn } from '@/lib/cn'
import { APP_NAME } from '@/lib/env'
import { type ThemeMode, useAppStore } from '@/store/appStore'

const THEME_OPTIONS: Array<{ mode: ThemeMode; icon: typeof Sun; label: string }> = [
  { mode: 'light', icon: Sun, label: '浅色' },
  { mode: 'dark', icon: Moon, label: '深色' },
  { mode: 'system', icon: SunMoon, label: '跟随系统' },
]

const NAV_ITEMS = [
  { to: '/', label: '首页', end: true },
  { to: '/ip', label: 'IP 工坊', end: false },
]

export function TopBar() {
  const themeMode = useAppStore((state) => state.themeMode)
  const setThemeMode = useAppStore((state) => state.setThemeMode)
  const openDialog = useAppStore((state) => state.openDialog)

  return (
    <header className="flex h-13 shrink-0 items-center justify-between gap-4 border-b border-line bg-panel px-4">
      <div className="flex min-w-0 items-center gap-3">
        <Link to="/" className="flex shrink-0 items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent text-white">
            <ImageIcon className="h-4 w-4" />
          </span>
          <span className="hidden text-[13px] font-semibold text-ink sm:block">{APP_NAME}</span>
        </Link>

        <nav className="flex items-center gap-1">
          {NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                cn(
                  'rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors',
                  isActive ? 'bg-accent-soft text-accent' : 'text-ink-3 hover:bg-hover hover:text-ink',
                )
              }
            >
              {item.label}
            </NavLink>
          ))}
        </nav>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <div className="flex rounded-lg border border-line p-0.5">
          {THEME_OPTIONS.map(({ mode, icon: Icon, label }) => (
            <button
              key={mode}
              type="button"
              aria-label={label}
              aria-pressed={themeMode === mode}
              title={label}
              onClick={() => setThemeMode(mode)}
              className={cn(
                'flex h-7 w-8 cursor-pointer items-center justify-center rounded-md transition-colors',
                themeMode === mode ? 'bg-accent-soft text-accent' : 'text-ink-3 hover:text-ink',
              )}
            >
              <Icon className="h-3.5 w-3.5" />
            </button>
          ))}
        </div>

        <IconButton label="模型设置" onClick={() => openDialog('settings')}>
          <Settings className="h-4 w-4" />
        </IconButton>
        <IconButton label="关于" onClick={() => openDialog('about')}>
          <Info className="h-4 w-4" />
        </IconButton>
      </div>
    </header>
  )
}
