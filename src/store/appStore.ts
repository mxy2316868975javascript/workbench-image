import { create } from 'zustand'

export type ThemeMode = 'dark' | 'light' | 'system'
export type ResolvedTheme = 'dark' | 'light'
export type DialogKind = 'about' | 'settings'
export type ToastTone = 'success' | 'error'

export interface Toast {
  id: string
  tone: ToastTone
  message: string
}

const THEME_KEY = 'workbench-theme'

/** 读取持久化的主题偏好；损坏或隐私模式不可用时回退到跟随系统。 */
export function loadThemeMode(): ThemeMode {
  try {
    const saved = localStorage.getItem(THEME_KEY)
    if (saved === 'dark' || saved === 'light' || saved === 'system') return saved
  } catch {
    /* 隐私模式忽略 */
  }
  return 'system'
}

interface AppState {
  themeMode: ThemeMode
  resolvedTheme: ResolvedTheme
  dialog: DialogKind | null
  toasts: Toast[]
  setThemeMode: (mode: ThemeMode) => void
  setResolvedTheme: (theme: ResolvedTheme) => void
  openDialog: (dialog: DialogKind) => void
  closeDialog: () => void
  pushToast: (tone: ToastTone, message: string) => void
  dismissToast: (id: string) => void
}

export const useAppStore = create<AppState>((set) => ({
  themeMode: loadThemeMode(),
  // index.html 在首屏前已经写好 class，这里跟随它，避免首帧跳变
  resolvedTheme: document.documentElement.classList.contains('dark') ? 'dark' : 'light',
  dialog: null,
  toasts: [],
  setThemeMode: (themeMode) => {
    try {
      localStorage.setItem(THEME_KEY, themeMode)
    } catch {
      /* 隐私模式忽略 */
    }
    set({ themeMode })
  },
  setResolvedTheme: (resolvedTheme) => set({ resolvedTheme }),
  openDialog: (dialog) => set({ dialog }),
  closeDialog: () => set({ dialog: null }),
  pushToast: (tone, message) => {
    const id = crypto.randomUUID()
    set((state) => ({ toasts: [...state.toasts, { id, tone, message }] }))
    window.setTimeout(() => {
      useAppStore.getState().dismissToast(id)
    }, 4000)
  },
  dismissToast: (id) => set((state) => ({ toasts: state.toasts.filter((toast) => toast.id !== id) })),
}))
