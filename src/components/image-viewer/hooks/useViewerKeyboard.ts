import { useEffect, useRef } from 'react'

export interface ViewerKeyboardActions {
  close: () => void
  prev: () => void
  next: () => void
  first: () => void
  last: () => void
  zoomIn: () => void
  zoomOut: () => void
  fit: () => void
  actual: () => void
  rotateLeft: () => void
  rotateRight: () => void
  flipHorizontal: () => void
  flipVertical: () => void
  toggleFullscreen: () => void
  toggleInfo: () => void
  toggleThumbnails: () => void
  toggleSlideshow: () => void
  toggleGrid: () => void
  toggleHelp: () => void
  download: () => void
  copy: () => void
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  const tag = target.tagName.toLowerCase()
  return tag === 'input' || tag === 'textarea' || tag === 'select' || target.isContentEditable
}

/** 捕获阶段处理查看器快捷键；Esc 在这里截断，避免穿透到外层 Modal 或活动面板。 */
export function useViewerKeyboard(open: boolean, enabled: boolean, actions: ViewerKeyboardActions): void {
  const actionsRef = useRef(actions)
  actionsRef.current = actions

  useEffect(() => {
    if (!open || !enabled) return

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopImmediatePropagation()
        actionsRef.current.close()
        return
      }

      if (event.metaKey || event.ctrlKey || event.altKey) return
      if (isEditableTarget(event.target)) return
      if (event.defaultPrevented) return

      const actionsCurrent = actionsRef.current
      switch (event.key) {
        case 'PageUp':
          event.preventDefault()
          actionsCurrent.prev()
          break
        case 'PageDown':
          event.preventDefault()
          actionsCurrent.next()
          break
        case '+':
        case '=':
          event.preventDefault()
          actionsCurrent.zoomIn()
          break
        case '-':
          event.preventDefault()
          actionsCurrent.zoomOut()
          break
        case '0':
          event.preventDefault()
          actionsCurrent.fit()
          break
        case '1':
          event.preventDefault()
          actionsCurrent.actual()
          break
        case 'r':
        case 'R':
          event.preventDefault()
          if (event.shiftKey) actionsCurrent.rotateLeft()
          else actionsCurrent.rotateRight()
          break
        case 'h':
        case 'H':
          event.preventDefault()
          actionsCurrent.flipHorizontal()
          break
        case 'v':
        case 'V':
          event.preventDefault()
          actionsCurrent.flipVertical()
          break
        case 'f':
        case 'F':
          event.preventDefault()
          actionsCurrent.toggleFullscreen()
          break
        case 'i':
        case 'I':
          event.preventDefault()
          actionsCurrent.toggleInfo()
          break
        case 'd':
        case 'D':
          event.preventDefault()
          actionsCurrent.download()
          break
        case 'c':
        case 'C':
          event.preventDefault()
          actionsCurrent.copy()
          break
        case ' ':
          event.preventDefault()
          actionsCurrent.toggleSlideshow()
          break
        case 'g':
        case 'G':
          event.preventDefault()
          actionsCurrent.toggleGrid()
          break
        case 't':
        case 'T':
          event.preventDefault()
          actionsCurrent.toggleThumbnails()
          break
        case '?':
          event.preventDefault()
          actionsCurrent.toggleHelp()
          break
        case 'Home':
          event.preventDefault()
          actionsCurrent.first()
          break
        case 'End':
          event.preventDefault()
          actionsCurrent.last()
          break
        default:
          break
      }
    }

    document.addEventListener('keydown', onKeyDown, true)
    return () => document.removeEventListener('keydown', onKeyDown, true)
  }, [open, enabled])
}
