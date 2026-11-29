import { useEffect, useState } from 'react'
import { Images, Wand2 } from 'lucide-react'
import { store, useStoreSelector } from './store/store'
import { operationLog } from './store/operationLog'
import { illustrationStore } from './store/illustrationStore'
import { ThemeProvider } from './theme/ThemeProvider'
import { TopBar } from './components/TopBar'
import { PromptPanel } from './components/PromptPanel'
import { TaskBoard } from './components/TaskBoard'
import { LogConsole } from './components/LogConsole'
import { HistoryPanel } from './components/HistoryPanel'
import { Lightbox } from './components/Lightbox'
import { SettingsDialog } from './components/SettingsDialog'
import { ConfirmDialog } from './components/ConfirmDialog'
import { TemplateDialog } from './components/TemplateDialog'
import { IllustrationWorkspace } from './components/illustration/IllustrationWorkspace'
import { IpWorkspace } from './components/ip/IpWorkspace'
import { GarmentWorkspace } from './components/garment/GarmentWorkspace'
import { ReverseWorkspace } from './components/reverse/ReverseWorkspace'
import { ImageReverseWorkspace } from './components/reverse/ImageReverseWorkspace'
import { IpPickerDialog } from './components/reverse/IpPickerDialog'
import { VisionSettingsDialog } from './components/reverse/VisionSettingsDialog'
import { GlobalLauncher, LauncherPageView } from './components/launcher'
import type { LauncherPageId } from './components/launcher'
import { XhsPostWizard } from './components/xhs-post/XhsPostWizard'

export default function App() {
  const { settingsLoaded, historyOpen, leftOpen, narrowView, workspace, demo } = useStoreSelector((state) => ({
    settingsLoaded: state.settingsLoaded,
    historyOpen: state.historyOpen,
    leftOpen: state.leftOpen,
    narrowView: state.narrowView,
    workspace: state.workspace,
    demo: state.demo,
  }), (previous, next) =>
    previous.settingsLoaded === next.settingsLoaded &&
    previous.historyOpen === next.historyOpen &&
    previous.leftOpen === next.leftOpen &&
    previous.narrowView === next.narrowView &&
    previous.workspace === next.workspace &&
    previous.demo === next.demo,
  )
  const runningCount = useStoreSelector((state) =>
    state.taskOrder.reduce((count, id) => count + (state.tasks[id]?.status === 'running' ? 1 : 0), 0),
  )

  const [slowOpen, setSlowOpen] = useState(false)
  // 占位页面与悬浮菜单状态；页面覆盖 main，不占用 workspace 枚举
  const [launcherPage, setLauncherPage] = useState<LauncherPageId | null>(null)
  const [launcherMenuOpen, setLauncherMenuOpen] = useState(false)
  const [xhsPostOpen, setXhsPostOpen] = useState(false)

  useEffect(() => {
    void store.init()
    if (!store.getState().demo) void illustrationStore.init()
    void operationLog.init({ persist: !store.getState().demo })
  }, [])

  // 数据库升级被其他标签页占用时，给出可操作的提示，而不是一直停在加载态
  useEffect(() => {
    if (settingsLoaded) return
    const timer = window.setTimeout(() => setSlowOpen(true), 6000)
    return () => window.clearTimeout(timer)
  }, [settingsLoaded])

  // 窄屏页签：看板上是否有进行中的任务（角标提示）

  // 切换工作区时退出占位页面，避免页面盖住刚切过去的工作区
  useEffect(() => {
    setLauncherPage(null)
  }, [workspace])

  if (!settingsLoaded) {
    return (
      <ThemeProvider>
        <div className="flex h-full flex-col items-center justify-center gap-1.5 bg-bg text-sm text-ink-3">
          <span>正在打开本地数据库…</span>
          {slowOpen && (
            <span className="text-xs text-ink-3">
              如果长时间停在这里，请关闭其他打开本应用的标签页后刷新。
            </span>
          )}
        </div>
      </ThemeProvider>
    )
  }

  return (
    <ThemeProvider>
      <div className="grid h-full grid-rows-[auto_1fr_auto] overflow-hidden">
        <div className="flex flex-col">
          <TopBar onOpenXhsPost={() => setXhsPostOpen(true)} />
          {demo && (
            <div className="border-b border-line bg-accent-soft px-4 py-1.5 text-center text-[11px] leading-5 text-accent">
              演示模式 · 示例数据，不会调用真实 API。下载仓库后在本地配置端点即可生成。
            </div>
          )}
        </div>
        {/* 窄屏页签（生成 / 看板），面板全高互斥显示，避免挤压重叠；仅生图工作台显示 */}
        <div className={`shrink-0 border-b border-line bg-panel lg:hidden ${workspace === 'image' && !launcherPage ? 'flex' : 'hidden'}`}>
          <button
            onClick={() => store.setNarrowView('generate')}
            className={`flex flex-1 items-center justify-center gap-1.5 py-2.5 text-[13px] font-medium transition-colors cursor-pointer ${
              narrowView === 'generate' ? 'border-b-2 border-accent text-accent' : 'text-ink-2 hover:text-ink'
            }`}
          >
            <Wand2 className="h-4 w-4" /> 生成
          </button>
          <button
            onClick={() => store.setNarrowView('board')}
            className={`relative flex flex-1 items-center justify-center gap-1.5 py-2.5 text-[13px] font-medium transition-colors cursor-pointer ${
              narrowView === 'board' ? 'border-b-2 border-accent text-accent' : 'text-ink-2 hover:text-ink'
            }`}
          >
            <Images className="h-4 w-4" /> 看板
            {runningCount > 0 && (
              <span className="absolute right-1/2 translate-x-[42px] flex h-4 min-w-4 items-center justify-center rounded-full bg-accent px-1 text-[10px] font-semibold text-white">
                {runningCount}
              </span>
            )}
          </button>
        </div>
        <main className="relative flex min-h-0 flex-col overflow-hidden lg:flex-row">
          {/* 反推重绘：与生图/漫画互斥显示，保持挂载以保留上传与编辑状态 */}
          <div className={`h-full min-h-0 w-full flex-col ${workspace === 'reverse' ? 'flex' : 'hidden'}`}>
            <ReverseWorkspace />
          </div>
          {/* 图片反推：独立上传 → Prompt 模块，保持挂载以保留草稿和预览状态 */}
          <div className={`h-full min-h-0 w-full flex-col ${workspace === 'image-reverse' ? 'flex' : 'hidden'}`}>
            <ImageReverseWorkspace />
          </div>
          {/* 正文配图：与生图三栏互斥显示，保持挂载以保留草稿与滚动位置 */}
          <div className={`h-full min-h-0 w-full flex-col ${workspace === 'manga' ? 'flex' : 'hidden'}`}>
            <IllustrationWorkspace />
          </div>
          {/* 个人 IP 工坊：独立工作区，保留项目与阶段状态 */}
          <div className={`h-full min-h-0 w-full flex-col ${workspace === 'ip' ? 'flex' : 'hidden'}`}>
            <IpWorkspace onOpenXhsPost={() => setXhsPostOpen(true)} />
          </div>
          {/* 服装拆解：独立项目与五步流程，保留上传和步骤状态 */}
          <div className={`h-full min-h-0 w-full flex-col ${workspace === 'garment' ? 'flex' : 'hidden'}`}>
            <GarmentWorkspace />
          </div>
          {/* 生成面板：宽屏常驻左栏，窄屏为「生成」页签页；保持挂载以保留草稿。
              收起时用宽度过渡而不是 display 切换，内层固定宽度防止内容在动画中回流。 */}
          <div
            className={`min-h-0 h-full w-full flex-col transition-[width] duration-300 ease-in-out lg:h-full lg:shrink-0 lg:overflow-hidden ${
              workspace === 'image' && narrowView === 'generate' ? 'flex' : 'hidden'
            } ${
              workspace === 'image'
                ? `lg:flex ${leftOpen ? 'lg:w-[300px] xl:w-[320px]' : 'lg:w-0'}`
                : 'lg:hidden'
            }`}
          >
            <div className="h-full w-full shrink-0 lg:w-[300px] xl:w-[320px]">
              <PromptPanel />
            </div>
          </div>
          {/* 任务看板：宽屏常驻中间，窄屏为「看板」页签页；仅生图工作台显示 */}
          <div
            className={`min-h-0 min-w-0 flex-1 border-t border-line lg:border-t-0 ${
              workspace === 'image'
                ? `${narrowView === 'board' ? 'block' : 'hidden'} lg:block`
                : 'hidden'
            }`}
          >
            <TaskBoard />
          </div>
          {/* 右栏（历史）：宽度过渡收起，内容靠右锚定；内层 shrink-0 防止 flex 压缩内容 */}
          <div
            className={`${workspace === 'image' ? 'xl:flex' : 'xl:hidden'} hidden min-h-0 shrink-0 justify-end overflow-hidden transition-[width] duration-300 ease-in-out ${
              historyOpen ? 'w-[340px]' : 'w-0'
            }`}
          >
            <div className="h-full w-[340px] shrink-0">
              <HistoryPanel />
            </div>
          </div>

          {/* 占位页面：覆盖主区域，保留顶栏与日志栏；返回后原工作区状态不变 */}
          {launcherPage && (
            <LauncherPageView
              page={launcherPage}
              onBack={() => setLauncherPage(null)}
              escapeDisabled={launcherMenuOpen}
            />
          )}

          {/* 做图文：任务级入口，覆盖主区域，不占用 workspace 枚举 */}
          {xhsPostOpen && <XhsPostWizard onClose={() => setXhsPostOpen(false)} />}
        </main>
        <LogConsole />

        {/* 窄屏历史抽屉（仅生图工作台） */}
        <div
          className={`fixed inset-0 z-40 bg-black/40 transition-opacity xl:hidden ${
            workspace === 'image' && historyOpen ? 'opacity-100' : 'pointer-events-none opacity-0'
          }`}
          onClick={() => store.toggleHistoryPanel(false)}
        />
        <div
          className={`fixed bottom-9 right-0 top-13 z-[45] w-86 max-w-[92vw] shadow-2xl transition-transform duration-200 xl:hidden ${
            workspace === 'image' && historyOpen ? 'translate-x-0' : 'translate-x-full'
          }`}
        >
          <HistoryPanel />
        </div>

        <Lightbox />
        <SettingsDialog />
        <VisionSettingsDialog />
        <TemplateDialog />
        {/* 悬浮入口与全局 IP 选择器；放在 ConfirmDialog 之前，删除确认框才能盖在上面 */}
        <GlobalLauncher
          page={launcherPage}
          onPageChange={setLauncherPage}
          onMenuOpenChange={setLauncherMenuOpen}
        />
        <IpPickerDialog />
        <ConfirmDialog />
      </div>
    </ThemeProvider>
  )
}
