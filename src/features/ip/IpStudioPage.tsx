import { ArrowLeft, Boxes } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Badge, EmptyState } from '@/components/ui'

export function IpStudioPage() {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-6 py-10">
      <header className="flex items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-semibold text-ink">IP 工坊</h1>
            <Badge>未接入</Badge>
          </div>
          <p className="text-xs text-ink-3">路由与导航已就位，业务模块后续接入。</p>
        </div>
        <Link
          to="/"
          className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-line px-3 text-xs text-ink-2 transition-colors hover:bg-hover hover:text-ink"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          返回首页
        </Link>
      </header>

      <EmptyState
        icon={<Boxes className="h-8 w-8" />}
        title="IP 工坊空页面"
        description="这里之后会放 IP 项目的阶段流程。当前只验证路由、布局和导航高亮，不包含任何业务逻辑。"
      />
    </div>
  )
}
