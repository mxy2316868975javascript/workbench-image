import { ArrowRight, Layers, Settings2, Sparkles } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Badge, Button, EmptyState } from '@/components/ui'
import { APP_NAME } from '@/lib/env'
import { describeBaseUrl, isConfigured, useSettingsStore } from '@/settings'
import { useAppStore } from '@/store/appStore'

export function HomePage() {
  const openDialog = useAppStore((state) => state.openDialog)
  const settings = useSettingsStore((state) => state.settings)
  const loaded = useSettingsStore((state) => state.loaded)
  const configured = isConfigured(settings)

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-7 px-6 py-10">
      <header className="space-y-2">
        <Badge tone="accent">骨架阶段</Badge>
        <h1 className="text-2xl font-semibold tracking-tight text-ink">{APP_NAME}</h1>
        <p className="max-w-xl text-sm leading-6 text-ink-2">
          工程地基已经就位：布局、主题、路由、状态层和模型配置。业务模块按 feature 逐个接入，不急着搬旧代码。
        </p>
      </header>

      <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-panel px-4 py-3">
        <div className="flex min-w-0 flex-wrap items-center gap-2 text-xs">
          <Badge tone={loaded && configured ? 'success' : 'warn'}>
            {loaded ? (configured ? '已配置' : '未配置') : '读取中'}
          </Badge>
          <span className="max-w-52 truncate text-ink-2">{describeBaseUrl(settings.baseUrl)}</span>
          <span className="text-ink-3">·</span>
          <span className="max-w-40 truncate text-ink-2">{settings.model || '未填写模型'}</span>
          <span className="text-ink-3">· 并发 {settings.concurrency}</span>
        </div>
        <Button size="sm" onClick={() => openDialog('settings')}>
          {configured ? '修改配置' : '去配置'}
        </Button>
      </section>

      <EmptyState
        icon={<Sparkles className="h-8 w-8" />}
        title="业务模块尚未接入"
        description="当前只有 IP 工坊空页面，用来验证路由、导航和布局。生图、任务队列、历史记录都不在这一步。"
        action={
          <div className="flex flex-wrap items-center justify-center gap-2">
            <Link
              to="/ip"
              className="inline-flex h-9 items-center gap-2 rounded-lg bg-accent px-4 text-[13px] font-medium text-white transition-opacity hover:opacity-90"
            >
              打开 IP 工坊
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Button leftIcon={<Settings2 className="h-4 w-4" />} onClick={() => openDialog('settings')}>
              配置模型
            </Button>
          </div>
        }
      />

      <section className="grid gap-3 sm:grid-cols-2">
        <article className="rounded-xl border border-line bg-panel p-4">
          <div className="flex items-center gap-2 text-xs font-medium text-ink">
            <Layers className="h-4 w-4 text-accent" />
            已就绪
          </div>
          <ul className="mt-2 space-y-1 text-xs leading-5 text-ink-2">
            <li>Vite + React 19 + TypeScript strict</li>
            <li>Tailwind token 与深浅色主题</li>
            <li>HashRouter + IP 工坊占位页</li>
            <li>Zustand / IndexedDB / 模型配置</li>
          </ul>
        </article>

        <article className="rounded-xl border border-line bg-panel p-4">
          <div className="flex items-center gap-2 text-xs font-medium text-ink">
            <Sparkles className="h-4 w-4 text-accent" />
            下一步
          </div>
          <ul className="mt-2 space-y-1 text-xs leading-5 text-ink-2">
            <li>按 feature 接入第一个真实业务</li>
            <li>再决定任务队列与数据表结构</li>
            <li>测试框架等业务稳定后补</li>
          </ul>
        </article>
      </section>
    </div>
  )
}
