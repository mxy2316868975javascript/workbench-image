import { useEffect, useState } from 'react'

function formatElapsed(ms: number): string {
  const seconds = Math.max(0, Math.round(ms / 1000))
  if (seconds < 60) return `${seconds}s`
  return `${Math.floor(seconds / 60)}m${seconds % 60}s`
}

/** 运行中的耗时每秒刷新；只有真正需要计时的行才创建 interval。 */
function useNow(active: boolean): number {
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    if (!active) return
    setNow(Date.now())
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [active])

  return now
}

export function Elapsed({
  startedAt,
  active = true,
  className,
}: {
  startedAt: number | null
  active?: boolean
  className?: string
}) {
  const now = useNow(active)
  if (startedAt === null) return null
  return <span className={className}>{formatElapsed(active ? now - startedAt : 0)}</span>
}
