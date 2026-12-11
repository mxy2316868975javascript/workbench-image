import { useEffect } from 'react'

/**
 * 锁页面内容滚动区来配合查看器：优先锁带 data-app-scroll 的容器，
 * 回退到 AppShell 的 main。body 的滚动锁由 Modal 自己管理，
 * 查看器不去改写它，避免在编辑器弹层内打开预览后把外层锁恢复成空值。
 */
export function useViewerScrollLock(open: boolean): void {
  useEffect(() => {
    if (!open) return

    const marked = Array.from(document.querySelectorAll<HTMLElement>('[data-app-scroll]'))
    const targets = marked.length > 0 ? marked : [document.querySelector<HTMLElement>('main') ?? document.body]

    const states = targets.map((target) => ({
      target,
      overflow: target.style.overflow,
      overscrollBehavior: target.style.overscrollBehavior,
      scrollTop: target.scrollTop,
    }))

    for (const { target } of states) {
      target.style.overflow = 'hidden'
      target.style.overscrollBehavior = 'none'
    }

    return () => {
      for (const { target, overflow, overscrollBehavior, scrollTop } of states) {
        target.style.overflow = overflow
        target.style.overscrollBehavior = overscrollBehavior
        target.scrollTop = scrollTop
      }
    }
  }, [open])
}
