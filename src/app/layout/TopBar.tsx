import { Info } from 'lucide-react'
import { Link, NavLink } from 'react-router-dom'
import { IconButton } from '@/components/ui'
import { cn } from '@/lib/cn'
import { APP_NAME } from '@/lib/env'
import { useAppStore } from '@/store/appStore'
import { LogoMark } from './LogoMark'

const NAV_ITEMS = [
  { to: '/', label: '首页', end: true },
  { to: '/skills', label: '技能', end: false },
  { to: '/characters', label: '角色卡', end: false },
  { to: '/image', label: '生图', end: false },
]

export function TopBar() {
  const openDialog = useAppStore((state) => state.openDialog)

  return (
    <header className="flex h-13 shrink-0 items-center justify-between gap-4 border-b border-line bg-panel px-4">
      <div className="flex min-w-0 items-center gap-3">
        <Link to="/" aria-label={APP_NAME} className="flex shrink-0 items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent text-on-accent">
            <LogoMark className="h-4.5 w-4.5" />
          </span>
          <span className="hidden text-[13px] font-semibold tracking-tight text-ink sm:block">{APP_NAME}</span>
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
        <IconButton label="关于" onClick={() => openDialog('about')}>
          <Info className="h-4 w-4" />
        </IconButton>
      </div>
    </header>
  )
}
