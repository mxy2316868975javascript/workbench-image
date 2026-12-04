import { useEffect, useState } from 'react'
import { formatDuration } from './model'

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
  return <span className={className}>{formatDuration(active ? now - startedAt : 0)}</span>
}
