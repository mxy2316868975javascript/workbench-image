import { LogIn, Square } from 'lucide-react'
import { Badge, Button, EmptyState } from '@/components/ui'
import type { LinkPlatform } from '@/lib/link/types'
import { platformLabel } from '@/lib/link/types'

export function LoginPanel({
  platform,
  message,
  running,
  done = false,
  onRetry,
  onStop,
}: {
  platform: LinkPlatform | null
  message: string
  running: boolean
  /** 已经抓到作品信息，登录阶段完成 */
  done?: boolean
  onRetry: () => void
  onStop: () => void
}) {
  if (!platform) {
    return (
      <EmptyState
        icon={<LogIn className="h-6 w-6" />}
        title="还没有链接"
        description="先在「链接解析」里粘贴小红书或抖音链接。"
      />
    )
  }

  const label = platformLabel(platform)
  return (
    <div className="space-y-3">
      <div
        className={
          done
            ? 'rounded-xl border border-success/30 bg-success-soft/40 px-3 py-2.5'
            : 'rounded-xl border border-warn/30 bg-warn-soft/50 px-3 py-2.5'
        }
      >
        <div className="flex items-center gap-2">
          <Badge tone={done ? 'success' : 'warn'}>{done ? '已登录' : '等待扫码'}</Badge>
          <span className="text-[10px] text-ink-3">{label}</span>
        </div>
        <p className="mt-1.5 text-[11px] leading-5 text-ink-2">
          {done ? '登录完成，抓取会继续读取内容。' : message || `请在弹出的浏览器窗口扫码登录${label}。`}
        </p>
      </div>

      {done ? null : (
        <ol className="space-y-1.5 text-[10.5px] leading-4 text-ink-2">
          <li>1. 切到 ego-browser 窗口，找到 {label} 登录弹窗。</li>
          <li>2. 用 {label} App 扫码；抖音如果出现滑块，请在窗口里完成。</li>
          <li>3. 登录成功后脚本会自动继续，不用回来点按钮。</li>
        </ol>
      )}

      <div className="flex flex-wrap gap-2">
        {running ? (
          <Button size="sm" variant="secondary" leftIcon={<Square className="h-3.5 w-3.5" />} onClick={onStop}>
            停止
          </Button>
        ) : (
          <Button size="sm" variant="primary" leftIcon={<LogIn className="h-3.5 w-3.5" />} onClick={onRetry}>
            重新打开抓取
          </Button>
        )}
      </div>

      <p className="text-[9px] leading-4 text-ink-3">
        登录态只留在本机 ego-browser 的 profile 里，不会写进结果文本或复制内容，也不会传给抓取接口。
      </p>
    </div>
  )
}
