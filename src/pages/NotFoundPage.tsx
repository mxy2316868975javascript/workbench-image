import { Compass } from 'lucide-react'
import { Link } from 'react-router-dom'
import { EmptyState } from '@/components/ui'

export function NotFoundPage() {
  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-4 px-6 py-16">
      <EmptyState
        icon={<Compass className="h-6 w-6" />}
        title="页面不存在"
        description="地址可能写错了，回工作台选一个模块继续。"
        action={
          <Link
            to="/"
            className="inline-flex h-9 items-center rounded-lg bg-accent px-4 text-[13px] font-semibold text-on-accent transition-colors hover:bg-accent-strong"
          >
            回到工作台
          </Link>
        }
      />
    </div>
  )
}
