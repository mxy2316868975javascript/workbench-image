import { type ReactNode, Suspense, useCallback, useMemo, useRef, useState } from 'react'
import { LazyImageViewerHost } from './lazyHost'
import { resolveOptions } from './options'
import type {
  ImageViewerApi,
  OpenViewerOptions,
  ViewerAction,
  ViewerCallbacks,
  ViewerHostHandle,
  ViewerImage,
  ViewerOptions,
} from './types'
import { ImageViewerContext } from './useImageViewer'

interface ViewerState {
  session: number
  open: boolean
  images: ViewerImage[]
  index: number
  options: ViewerOptions
  actions: ViewerAction[]
  callbacks: ViewerCallbacks
}

const initialState: ViewerState = {
  session: 0,
  open: false,
  images: [],
  index: 0,
  options: resolveOptions(),
  actions: [],
  callbacks: {},
}

interface ImageViewerProviderProps {
  children: ReactNode
}

export function ImageViewerProvider({ children }: ImageViewerProviderProps) {
  const [state, setState] = useState<ViewerState>(initialState)
  const [hasOpened, setHasOpened] = useState(false)
  const stateRef = useRef(state)
  const hostRef = useRef<ViewerHostHandle | null>(null)
  const restoreFocusRef = useRef<HTMLElement | null>(null)

  stateRef.current = state

  const open = useCallback((images: ViewerImage[], index = 0, options?: OpenViewerOptions) => {
    if (images.length === 0) return

    const nextIndex = Math.min(Math.max(index, 0), images.length - 1)

    if (!stateRef.current.open) {
      const active = document.activeElement
      restoreFocusRef.current =
        active instanceof HTMLElement && active !== document.body && !active.closest('.wb-viewer') ? active : null
    }

    setHasOpened(true)
    setState((previous) => ({
      session: previous.session + 1,
      open: true,
      images,
      index: nextIndex,
      options: resolveOptions(options),
      actions: options?.actions ?? [],
      callbacks: options?.callbacks ?? {},
    }))
    options?.callbacks?.onOpenChange?.(true)
  }, [])

  const scheduleFocusRestore = useCallback((delay: number) => {
    window.setTimeout(() => {
      if (stateRef.current.open) return
      const target = restoreFocusRef.current
      if (!target) return

      restoreFocusRef.current = null
      if (target.isConnected) target.focus()
    }, delay)
  }, [])

  const close = useCallback(() => {
    const current = stateRef.current
    if (!current.open) return

    current.callbacks.onOpenChange?.(false)
    current.callbacks.onClose?.()
    setState((previous) => ({ ...previous, open: false }))
    scheduleFocusRestore(350)
  }, [scheduleFocusRestore])

  const handleIndexChange = useCallback((index: number) => {
    const current = stateRef.current
    setState((previous) => ({ ...previous, index }))
    current.callbacks.onIndexChange?.(index)
  }, [])

  const handleExited = useCallback(() => {
    scheduleFocusRestore(50)
  }, [scheduleFocusRestore])

  const registerHandle = useCallback((handle: ViewerHostHandle | null) => {
    hostRef.current = handle
  }, [])

  const api = useMemo<ImageViewerApi>(
    () => ({
      open,
      close,
      next: () => hostRef.current?.next(),
      prev: () => hostRef.current?.prev(),
      goTo: (index) => hostRef.current?.goTo(index),
    }),
    [open, close],
  )

  return (
    <ImageViewerContext.Provider value={api}>
      {children}
      {hasOpened ? (
        <Suspense fallback={null}>
          <LazyImageViewerHost
            key={state.session}
            open={state.open}
            images={state.images}
            index={state.index}
            options={state.options}
            actions={state.actions}
            callbacks={state.callbacks}
            onClose={close}
            onIndexChange={handleIndexChange}
            onExited={handleExited}
            registerHandle={registerHandle}
          />
        </Suspense>
      ) : null}
    </ImageViewerContext.Provider>
  )
}
