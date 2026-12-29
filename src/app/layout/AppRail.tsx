import {
  Activity,
  BookUser,
  Home,
  Info,
  Link2,
  type LucideIcon,
  Palette,
  Settings,
  Sparkles,
  Workflow,
} from 'lucide-react'
import { Link, NavLink } from 'react-router-dom'
import { cn } from '@/lib/cn'
import { APP_NAME } from '@/lib/env'
import { useActivityStore } from '@/store/activityStore'
import { useAppStore } from '@/store/appStore'
import { LogoMark } from './LogoMark'

const NAV_ITEMS = [
  { to: '/', label: '工作台', icon: Home, end: true },
  { to: '/links', label: '链接拆解', icon: Link2, end: true },
  { to: '/nails', label: '美甲', icon: Sparkles, end: true },
  { to: '/styles', label: '风格生图', icon: Palette, end: true },
  { to: '/characters', label: '角色卡', icon: BookUser, end: false },
  { to: '/workflow', label: '工作流', icon: Workflow, end: true },
] as const

/** 品牌砖：底色与侧栏一致，细描边加冷色微光托住粉紫到青的渐变字标 */
const BRAND_TILE = 'bg-[#12151b] ring-1 ring-inset ring-white/[0.08] shadow-[0_0_12px_-6px_rgb(108_252_254/0.35)]'

/** 侧栏单项：图标在上、标签在下；选中只提亮中性底和字色，绿色留给边缘指示条 */
const RAIL_ITEM =
  'group relative flex w-full flex-col items-center gap-1.5 rounded-xl py-2 text-[11px] font-medium leading-none transition-colors'

function railItemClass(active: boolean): string {
  return cn(RAIL_ITEM, active ? 'bg-subtle text-accent' : 'text-ink-3 hover:bg-subtle/55 hover:text-ink-2')
}

/** 选中项左缘的荧光条：贴住侧栏外沿，与中性选中底一起标记当前位置 */
function RailActiveBar() {
  return (
    <span
      aria-hidden="true"
      className="absolute top-1/2 -left-2 h-[18px] w-[3px] -translate-y-1/2 rounded-r-full bg-accent shadow-[0_0_10px_rgb(126_231_135/0.55)]"
    />
  )
}

function RailIcon({ icon: Icon, active = false }: { icon: LucideIcon; active?: boolean }) {
  return (
    <span className="flex h-5 w-5 items-center justify-center">
      <Icon
        strokeWidth={active ? 2.1 : 1.8}
        className={cn('h-[18px] w-[18px]', active && 'drop-shadow-[0_0_6px_rgb(126_231_135/0.5)]')}
      />
    </span>
  )
}

export function AppRail() {
  const openDialog = useAppStore((state) => state.openDialog)
  const activityOpen = useActivityStore((state) => state.open)
  const toggleActivity = useActivityStore((state) => state.toggle)
  const unread = useActivityStore((state) => state.unread)
  const latest = useActivityStore((state) => state.entries[0])
  const isRunning = latest?.phase === 'start' || latest?.phase === 'first-token' || latest?.phase === 'progress'

  return (
    <>
      <aside className="hidden w-[72px] shrink-0 flex-col items-center justify-between border-r border-line/70 bg-[#12151b] py-3.5 md:flex">
        <div className="flex w-full flex-col items-center gap-5">
          <Link
            to="/"
            aria-label={APP_NAME}
            title={APP_NAME}
            className={cn(
              'flex h-9 w-9 items-center justify-center rounded-[11px] transition-transform duration-150 hover:scale-[1.04]',
              BRAND_TILE,
            )}
          >
            <LogoMark className="h-9 w-9" />
          </Link>

          <nav aria-label="主导航" className="flex w-full flex-col items-center gap-1 px-2">
            {NAV_ITEMS.map((item) => (
              <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => railItemClass(isActive)}>
                {({ isActive }) => (
                  <>
                    {isActive ? <RailActiveBar /> : null}
                    <RailIcon icon={item.icon} active={isActive} />
                    <span className="tracking-[0.02em]">{item.label}</span>
                  </>
                )}
              </NavLink>
            ))}
          </nav>
        </div>

        <div className="flex w-full flex-col items-center gap-1 px-2">
          <span aria-hidden="true" className="mb-1.5 h-px w-9 bg-line/80" />

          <button
            type="button"
            onClick={toggleActivity}
            aria-expanded={activityOpen}
            aria-controls="activity-panel"
            title="调用记录"
            className={cn('cursor-pointer', railItemClass(activityOpen))}
          >
            {activityOpen ? <RailActiveBar /> : null}
            <span className="relative flex h-5 w-5 items-center justify-center">
              <Activity
                strokeWidth={activityOpen ? 2.1 : 1.8}
                className={cn(
                  'h-[18px] w-[18px]',
                  isRunning && 'animate-pulse text-accent',
                  activityOpen && !isRunning && 'drop-shadow-[0_0_6px_rgb(126_231_135/0.5)]',
                )}
              />
              {unread > 0 ? (
                <span className="absolute -top-1 -right-2 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-accent px-1 text-[9px] leading-none font-bold text-on-accent">
                  {unread > 9 ? '9+' : unread}
                </span>
              ) : null}
            </span>
            <span className="tracking-[0.02em]">日志</span>
          </button>

          <button
            type="button"
            onClick={() => openDialog('about')}
            title="关于"
            aria-label="关于"
            className={cn('cursor-pointer', railItemClass(false))}
          >
            <RailIcon icon={Info} />
            <span className="tracking-[0.02em]">关于</span>
          </button>

          <button
            type="button"
            onClick={() => openDialog('settings')}
            title="设置"
            aria-label="设置"
            className={cn('cursor-pointer', railItemClass(false))}
          >
            <RailIcon icon={Settings} />
            <span className="tracking-[0.02em]">设置</span>
          </button>
        </div>
      </aside>

      <header className="flex h-12 shrink-0 items-center gap-2 border-b border-line bg-panel px-3 md:hidden">
        <Link to="/" aria-label={APP_NAME} className="flex shrink-0 items-center">
          <span className={cn('flex h-8 w-8 items-center justify-center rounded-lg', BRAND_TILE)}>
            <LogoMark className="h-8 w-8" />
          </span>
        </Link>

        <nav aria-label="主导航" className="flex min-w-0 flex-1 items-center justify-center gap-1 overflow-x-auto">
          {NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                cn(
                  'shrink-0 rounded-lg px-2.5 py-2 text-xs font-medium leading-none transition-colors',
                  isActive ? 'bg-subtle text-accent' : 'text-ink-3 hover:bg-subtle/55 hover:text-ink-2',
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
          className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-ink-3 transition-colors hover:bg-subtle/55 hover:text-ink-2"
        >
          <Info className="h-4 w-4" strokeWidth={1.8} />
        </button>

        <button
          type="button"
          onClick={() => openDialog('settings')}
          aria-label="设置"
          className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-ink-3 transition-colors hover:bg-subtle/55 hover:text-ink-2"
        >
          <Settings className="h-4 w-4" strokeWidth={1.8} />
        </button>
      </header>
    </>
  )
}
