import { create } from 'zustand'

export type DialogKind = 'about' | 'settings'
export type ToastTone = 'success' | 'error'

export interface Toast {
  id: string
  tone: ToastTone
  message: string
}

interface AppState {
  dialog: DialogKind | null
  toasts: Toast[]
  openDialog: (dialog: DialogKind) => void
  closeDialog: () => void
  pushToast: (tone: ToastTone, message: string) => void
  dismissToast: (id: string) => void
}

export const useAppStore = create<AppState>((set) => ({
  dialog: null,
  toasts: [],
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
