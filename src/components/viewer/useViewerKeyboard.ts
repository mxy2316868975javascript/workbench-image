import { useEffect } from 'react'
import { hasOpenModal } from '../overlay'
import { isTopViewer } from './viewerStack'
import { wrapIndex } from './utils'

interface ViewerKeyboardOptions {
  active: boolean
  viewerId: symbol
  index: number
  count: number
  onIndexChange: (next: number) => void
  onClose: () => void
}

/**
 * 查看器键盘交互：Esc 关闭、←/→ 循环切图。
 * Modal（确认框等）在最上层时整体让位；多个查看器同时打开时只响应最上层。
 */
export function useViewerKeyboard(options: ViewerKeyboardOptions): void {
  const { active, viewerId, index, count, onIndexChange, onClose } = options

  useEffect(() => {
    if (!active) return
    const onKey = (event: KeyboardEvent) => {
      if (hasOpenModal() || !isTopViewer(viewerId)) return
      if (event.key === 'Escape') {
        onClose()
      } else if (event.key === 'ArrowLeft') {
        onIndexChange(wrapIndex(index, -1, count))
      } else if (event.key === 'ArrowRight') {
        onIndexChange(wrapIndex(index, 1, count))
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [active, viewerId, index, count, onIndexChange, onClose])
}
