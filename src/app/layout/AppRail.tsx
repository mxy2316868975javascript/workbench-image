import { Activity, BookUser, FileText, FlaskConical, Grip, Home, Info, Sparkles, Wand2 } from 'lucide-react'
import { Link, NavLink } from 'react-router-dom'
import { cn } from '@/lib/cn'
import { APP_NAME } from '@/lib/env'
import { useActivityStore } from '@/store/activityStore'
import { useAppStore } from '@/store/appStore'
import { LogoMark } from './LogoMark'

const NAV_ITEMS = [
  { to: '/', label: '工作台', icon: Home, end: true },
  { to: '/draw', label: '生图', icon: Sparkles, end: true },
  { to: '/image', label: '漫画', icon: Wand2, end: false },
  { to: '/perler', label: '拼豆', icon: Grip, end: true },
  { to: '/lab', label: '创作', icon: FlaskConical, end: true },
  { to: '/posts', label: '图文', icon: FileText, end: false },
  { to: '/characters', label: '角色卡', icon: BookUser, end: false },
] as const

/** 品牌琥珀渐变，与 public/favicon.svg 保持一致 */
const BRAND_TILE =
  'bg-[linear-gradient(135deg,#e87f30_0%,#f59a4a_55%,#ffb877_100%)] text-[#12151b] ring-1 ring-inset ring-white/15'

export function AppRail() {
  const openDialog = useAppStore((state) => state.openDialog)
  const activityOpen = useActivityStore((state) => state.open)
  const toggleActivity = useActivityStore((state) => state.toggle)
  const unread = useActivityStore((state) => state.unread)
  const latest = useActivityStore((state) => state.entries[0])
  const isRunning = latest?.phase === 'start' || latest?.phase === 'first-token' || latest?.phase === 'progress'

  return (
    <>
      <aside
        aria-label="主导航"
        className="hidden w-16 shrink-0 flex-col items-center justify-between border-r border-line bg-panel py-3 md:flex"
      >
        <div className="flex w-full flex-col items-center gap-4">
          <Link
            to="/"
            aria-label={APP_NAME}
            title={APP_NAME}
            className={cn(
              'flex h-10 w-10 items-center justify-center rounded-xl shadow-xs transition-transform hover:scale-105',
              BRAND_TILE,
            )}
          >
            <LogoMark className="h-10 w-10" />
          </Link>

          <nav className="flex w-full flex-col items-center gap-1.5 px-2">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    cn(
                      'group relative flex w-full flex-col items-center gap-1 rounded-xl py-2 text-[10px] font-medium transition-colors',
                      isActive ? 'bg-accent-soft text-accent' : 'text-ink-3 hover:bg-hover hover:text-ink',
                    )
                  }
                >
                  {({ isActive }) => (
                    <>
                      {isActive ? (
                        <span className="absolute left-0 top-2.5 bottom-2.5 w-0.5 rounded-r bg-accent" />
                      ) : null}
                      <Icon className="h-4.5 w-4.5" />
                      <span>{item.label}</span>
                    </>
                  )}
                </NavLink>
              )
            })}
          </nav>
        </div>

        <div className="flex w-full flex-col items-center gap-1.5 px-2">
          <button
            type="button"
            onClick={toggleActivity}
            aria-expanded={activityOpen}
            aria-controls="activity-panel"
            title="调用记录"
            className={cn(
              'relative flex w-full cursor-pointer flex-col items-center gap-1 rounded-xl py-2 text-[10px] font-medium transition-colors',
              activityOpen ? 'bg-accent-soft text-accent' : 'text-ink-3 hover:bg-hover hover:text-ink',
            )}
          >
            <span className="relative">
              <Activity className={cn('h-4 w-4', isRunning && 'animate-pulse text-accent')} />
              {unread > 0 ? (
                <span className="absolute -top-1 -right-1.5 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-accent px-1 text-[9px] font-bold text-on-accent">
                  {unread > 9 ? '9+' : unread}
                </span>
              ) : null}
            </span>
            <span>日志</span>
          </button>

          <button
            type="button"
            onClick={() => openDialog('about')}
            title="关于"
            aria-label="关于"
            className="flex h-9 w-full cursor-pointer items-center justify-center rounded-xl text-ink-3 transition-colors hover:bg-hover hover:text-ink"
          >
            <Info className="h-4 w-4" />
          </button>
        </div>
      </aside>

      <header className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-line bg-panel px-3 md:hidden">
        <Link to="/" aria-label={APP_NAME} className="flex shrink-0 items-center gap-2">
          <span className={cn('flex h-7 w-7 items-center justify-center rounded-lg', BRAND_TILE)}>
            <LogoMark className="h-7 w-7" />
          </span>
        </Link>

        <nav className="flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto">
          {NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                cn(
                  'shrink-0 rounded-lg px-2 py-1 text-xs font-medium transition-colors',
                  isActive ? 'bg-accent-soft text-accent' : 'text-ink-3 hover:bg-hover hover:text-ink',
                )
              }
            >
              {item.label}
            </NavLink>
          ))}
        </nav>

        <button
          type="button"
          onClick={() => openDialog('about')}
          aria-label="关于"
          className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-ink-3 hover:bg-hover hover:text-ink"
        >
          <Info className="h-4 w-4" />
        </button>
      </header>
    </>
  )
}
