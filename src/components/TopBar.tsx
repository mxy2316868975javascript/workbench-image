/** 顶栏：工作区切换、左右栏开关、存储用量、主题切换、设置入口 */
import {
  Database,
  FileText,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  ScanSearch,
  ScanText,
  Settings,
  Shirt,
  Sparkles,
  Sun,
  SunMoon,
  UserRound,
  Wand2,
} from 'lucide-react'
import { store, useStoreSelector } from '../store/store'
import { illustrationStore, useIllustrationStoreSelector } from '../store/illustrationStore'
import { reverseStore, useReverseStoreSelector } from '../store/reverseStore'
import { garmentStore, useGarmentStoreSelector } from '../store/garmentStore'
import { useImageReverseStoreSelector } from '../store/imageReverseStore'
import { useTheme, type ThemeMode } from '../theme/ThemeProvider'
import { formatBytes } from '../lib/image-utils'

const THEME_OPTIONS: Array<{ mode: ThemeMode; icon: typeof Sun; title: string }> = [
  { mode: 'dark', icon: Moon, title: '深色' },
  { mode: 'light', icon: Sun, title: '浅色' },
  { mode: 'system', icon: SunMoon, title: '跟随系统' },
]

const WORKSPACES = [
  { id: 'image' as const, icon: Wand2, label: '生图', title: '生图工作台' },
  { id: 'manga' as const, icon: FileText, label: '配图', title: '正文配图' },
  { id: 'reverse' as const, icon: ScanSearch, label: '反推重绘', title: '反推重绘' },
  { id: 'image-reverse' as const, icon: ScanText, label: '图片反推', title: '图片反推' },
  { id: 'ip' as const, icon: UserRound, label: 'IP 库', title: 'IP 库与模板' },
  { id: 'garment' as const, icon: Shirt, label: '服装拆解', title: '服装拆解' },
]

interface TopBarProps {
  /** 打开「做一篇图文」一键向导 */
  onOpenXhsPost?: () => void
}

export function TopBar({ onOpenXhsPost }: TopBarProps) {
  const { settings, storageUsage, settingsOpen, historyOpen, leftOpen, workspace } = useStoreSelector((state) => ({
    settings: state.settings,
    storageUsage: state.storageUsage,
    settingsOpen: state.settingsOpen,
    historyOpen: state.historyOpen,
    leftOpen: state.leftOpen,
    workspace: state.workspace,
  }), (previous, next) =>
    previous.settings === next.settings &&
    previous.storageUsage === next.storageUsage &&
    previous.settingsOpen === next.settingsOpen &&
    previous.historyOpen === next.historyOpen &&
    previous.leftOpen === next.leftOpen &&
    previous.workspace === next.workspace,
  )
  const { activeProjectId, projects, loaded: illustrationLoaded, illustrationSettingsOpen } =
    useIllustrationStoreSelector((state) => ({
      activeProjectId: state.activeProjectId,
      projects: state.projects,
      loaded: state.loaded,
      illustrationSettingsOpen: state.settingsOpen,
    }), (previous, next) =>
      previous.activeProjectId === next.activeProjectId &&
      previous.projects === next.projects &&
      previous.loaded === next.loaded &&
      previous.illustrationSettingsOpen === next.illustrationSettingsOpen,
    )
  const { project: reverseProject, settingsOpen: reverseSettingsOpen, effectiveModel, effectiveModelSource } =
    useReverseStoreSelector((state) => ({
      project: state.project,
      settingsOpen: state.settingsOpen,
      effectiveModel: state.effectiveModel,
      effectiveModelSource: state.effectiveModelSource,
    }), (previous, next) =>
      previous.project === next.project &&
      previous.settingsOpen === next.settingsOpen &&
      previous.effectiveModel === next.effectiveModel &&
      previous.effectiveModelSource === next.effectiveModelSource,
    )
  const imageReverseItems = useImageReverseStoreSelector((state) => state.items)
  const { project: garmentProject, settingsOpen: garmentSettingsOpen, settings: garmentSettings } =
    useGarmentStoreSelector((state) => ({
      project: state.activeProjectId ? state.projects[state.activeProjectId] : undefined,
      settingsOpen: state.settingsOpen,
      settings: state.settings,
    }), (previous, next) =>
      previous.project === next.project &&
      previous.settingsOpen === next.settingsOpen &&
      previous.settings === next.settings,
    )
  const { mode, setMode } = useTheme()
  const activeProject = activeProjectId ? projects[activeProjectId] : undefined

  const openWorkspaceSettings = () => {
    if (workspace === 'manga') illustrationStore.openSettings()
    else if (workspace === 'reverse' || workspace === 'image-reverse') reverseStore.openSettings()
    else if (workspace === 'garment') garmentStore.openSettings()
    else store.openSettings()
  }

  return (
    <header className="flex h-13 shrink-0 items-center justify-between border-b border-line bg-panel px-4">
      <div className="flex items-center gap-2.5">
        {/* 左栏切换（仅生图工作台有三栏面板；漫画工作台自带项目栏，隐藏该按钮） */}
        <button
          onClick={() => store.toggleLeftPanel()}
          title={leftOpen ? '收起生成面板' : '展开生成面板'}
          className={`${workspace === 'image' ? 'lg:flex' : 'hidden'} hidden h-9 w-9 items-center justify-center rounded-lg border border-line transition-colors cursor-pointer ${
            leftOpen ? 'bg-accent-soft text-accent' : 'text-ink-2 hover:bg-hover hover:text-ink'
          }`}
        >
          {leftOpen ? <PanelLeftClose className="h-4 w-4" /> : <PanelLeftOpen className="h-4 w-4" />}
        </button>

        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent text-white">
          <svg viewBox="0 0 24 24" className="h-4.5 w-4.5" fill="none" stroke="currentColor" strokeWidth="2">
            <rect x="3" y="3" width="18" height="18" rx="3" />
            <circle cx="9" cy="9" r="2" />
            <path d="M21 15l-4.5-5.5L10 16l-2.5-3L3 18" />
          </svg>
        </div>

        {/* 任务级入口：把反推 → 配图压成一条链路 */}
        {onOpenXhsPost && (
          <button
            onClick={onOpenXhsPost}
            title="做一篇小红书图文"
            className="flex h-7.5 shrink-0 items-center gap-1.5 rounded-lg bg-accent px-2.5 text-xs font-medium text-white transition-opacity cursor-pointer hover:opacity-90"
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">做图文</span>
          </button>
        )}

        {/* 工作区切换：生图工作台 / 漫画工作室 */}
        <div className="flex max-w-full overflow-x-auto rounded-lg border border-line p-0.5">
          {WORKSPACES.map(({ id, icon: Icon, label, title }) => (
            <button
              key={id}
              onClick={() => store.setWorkspace(id)}
              title={title}
              className={`flex h-7.5 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors cursor-pointer ${
                workspace === id ? 'bg-accent-soft text-accent' : 'text-ink-3 hover:text-ink'
              }`}
            >
              <Icon className="h-3.5 w-3.5" /> <span className="hidden sm:inline">{label}</span>
            </button>
          ))}
        </div>

        <div className="hidden min-w-0 leading-tight sm:block">
          <div className="truncate text-[13px] font-medium text-ink">
            {workspace === 'manga'
              ? activeProject?.title ?? (illustrationLoaded ? '未选择项目' : '…')
              : workspace === 'reverse'
                ? '反推重绘'
                : workspace === 'image-reverse'
                  ? '图片反推'
                  : workspace === 'ip'
                    ? 'IP 库与模板'
                    : workspace === 'garment'
                      ? garmentProject?.title ?? '服装拆解'
                      : '生图工作台'}
          </div>
          <div className="truncate text-[11px] text-ink-3">
            {workspace === 'manga'
              ? activeProject?.adhd?.cards.length
                ? `${activeProject.adhd.cards.length} 张 ADHD 行动卡 / ${activeProject.shots.length} 张配图 · 数据仅存本浏览器`
                : activeProject?.classic?.pages.length
                  ? `${activeProject.classic.pages.length} 页古风双格 / ${activeProject.shots.length} 张配图 · 数据仅存本浏览器`
                  : `${activeProject?.shots.length ?? 0} 张配图 · 数据仅存本浏览器`
              : workspace === 'reverse'
                ? `${effectiveModel ? `${effectiveModel} · ${effectiveModelSource === 'text' ? '文本' : '视觉'}` : '未配置反推模型'} · ${reverseProject?.items.length ?? 0} 张原图`
                : workspace === 'image-reverse'
                  ? `${effectiveModel ? `${effectiveModel} · ${effectiveModelSource === 'text' ? '文本' : '视觉'}` : '未配置反推模型'} · ${imageReverseItems.length} 张图片`
                  : workspace === 'ip'
                    ? '内置模板与自定义 IP · 数据仅存本浏览器'
                    : workspace === 'garment'
                      ? `${garmentSettings.model || '未配置拆解模型'} · ${garmentProject?.parts.length ?? 0} 个部件 · 数据仅存本浏览器`
                      : `${settings.model} · 数据仅存本浏览器`}
          </div>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <div
          className="hidden items-center gap-1.5 rounded-lg border border-line px-2.5 py-1.5 text-xs text-ink-2 sm:flex"
          title={storageUsage ? `已用 ${formatBytes(storageUsage.usage)} / 配额约 ${formatBytes(storageUsage.quota)}` : 'IndexedDB 存储用量'}
        >
          <Database className="h-3.5 w-3.5" />
          {storageUsage ? formatBytes(storageUsage.usage) : '…'}
        </div>

        <div className="flex rounded-lg border border-line p-0.5">
          {THEME_OPTIONS.map(({ mode: m, icon: Icon, title }) => (
            <button
              key={m}
              title={title}
              onClick={() => setMode(m)}
              className={`flex h-7 w-8 items-center justify-center rounded-md transition-colors cursor-pointer ${
                mode === m ? 'bg-accent-soft text-accent' : 'text-ink-3 hover:text-ink'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
            </button>
          ))}
        </div>

        <button
          onClick={() => store.toggleHistoryPanel()}
          title={historyOpen ? '收起历史记录' : '展开历史记录'}
          className={`${workspace === 'image' ? 'flex' : 'hidden'} h-9 w-9 items-center justify-center rounded-lg border border-line transition-colors cursor-pointer ${
            historyOpen ? 'bg-accent-soft text-accent' : 'text-ink-2 hover:bg-hover hover:text-ink'
          }`}
        >
          {historyOpen ? <PanelRightClose className="h-4 w-4" /> : <PanelRightOpen className="h-4 w-4" />}
        </button>

        <button
          onClick={openWorkspaceSettings}
          title={workspace === 'manga' ? '正文配图设置' : workspace === 'reverse' || workspace === 'image-reverse' ? '反推设置' : workspace === 'garment' ? '服装拆解端点' : '设置'}
          className={`flex h-9 w-9 items-center justify-center rounded-lg border border-line transition-colors cursor-pointer ${
            (workspace === 'image' && settingsOpen) ||
            (workspace === 'manga' && illustrationSettingsOpen) ||
            (workspace === 'garment' && garmentSettingsOpen) ||
            ((workspace === 'reverse' || workspace === 'image-reverse') && reverseSettingsOpen)
              ? 'bg-accent-soft text-accent'
              : 'text-ink-2 hover:bg-hover hover:text-ink'
          }`}
        >
          <Settings className="h-4 w-4" />
        </button>
      </div>
    </header>
  )
}
