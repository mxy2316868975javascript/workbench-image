import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { LazyImageViewerHost } from './lazyHost'
import { resolveOptions } from './options'
import type { ImageViewerProps, ViewerHostHandle } from './types'

/** 受控用法：页面自己管理 open/index，不依赖全局 Provider。 */
export function ImageViewer({
  images,
  open,
  index,
  defaultIndex = 0,
  options,
  actions = [],
  callbacks = {},
  onOpenChange,
  onIndexChange,
  onClose,
  className,
}: ImageViewerProps) {
  const [mounted, setMounted] = useState(open)
  const [currentIndex, setCurrentIndex] = useState(index ?? defaultIndex)
  const [session, setSession] = useState(0)
  const previousOpenRef = useRef(open)
  const restoreFocusRef = useRef<HTMLElement | null>(null)
  const hostRef = useRef<ViewerHostHandle | null>(null)

  const resolvedOptions = useMemo(() => resolveOptions(options), [options])

  useEffect(() => {
    if (open && !previousOpenRef.current) {
      const active = document.activeElement
      restoreFocusRef.current =
        active instanceof HTMLElement && active !== document.body && !active.closest('.wb-viewer') ? active : null
      setSession((value) => value + 1)
    }
    if (open) setMounted(true)
    previousOpenRef.current = open
  }, [open])

  useEffect(() => {
    if (index === undefined) return
    setCurrentIndex(index)
    if (open) hostRef.current?.goTo(index)
  }, [index, open])

  const registerHandle = useCallback((handle: ViewerHostHandle | null) => {
    hostRef.current = handle
  }, [])

  const handleClose = useCallback(() => {
    onOpenChange?.(false)
    onClose?.()
    callbacks.onClose?.()
  }, [callbacks, onClose, onOpenChange])

  const handleIndexChange = useCallback(
    (nextIndex: number) => {
      setCurrentIndex(nextIndex)
      onIndexChange?.(nextIndex)
      callbacks.onIndexChange?.(nextIndex)
    },
    [callbacks, onIndexChange],
  )

  const handleExited = useCallback(() => {
    const target = restoreFocusRef.current
    restoreFocusRef.current = null
    if (!target) return

    window.setTimeout(() => {
      if (target.isConnected) target.focus()
    }, 50)
  }, [])

  if (!mounted) return null

  return (
    <Suspense fallback={null}>
      <LazyImageViewerHost
        key={session}
        open={open}
        images={images}
        index={currentIndex}
        options={resolvedOptions}
        actions={actions}
        callbacks={callbacks}
        onClose={handleClose}
        onIndexChange={handleIndexChange}
        onExited={handleExited}
        registerHandle={registerHandle}
        className={className}
      />
    </Suspense>
  )
}
