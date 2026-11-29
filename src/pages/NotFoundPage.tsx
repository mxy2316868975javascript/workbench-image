import { Compass } from 'lucide-react'
import { Link } from 'react-router-dom'
import { EmptyState } from '@/components/ui'

export function NotFoundPage() {
  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-4 px-6 py-16">
      <EmptyState
        icon={<Compass className="h-8 w-8" />}
        title="页面不存在"
        description="地址可能写错了，或者这个模块还没有接入。"
        action={
          <Link
            to="/"
            className="inline-flex h-9 items-center rounded-lg border border-line px-4 text-[13px] text-ink-2 transition-colors hover:bg-hover hover:text-ink"
          >
            回到首页
          </Link>
        }
      />
    </div>
  )
}
