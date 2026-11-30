import { create } from 'zustand'
import { type ModelActivity, subscribeActivity } from '@/lib/model-activity'

/** 只留最近 50 条：日志是过程信息，不落库、刷新即清空。 */
const MAX_ENTRIES = 50

interface ActivityState {
  entries: ModelActivity[]
  open: boolean
  /** 收起状态下新增的条数，展开时清零 */
  unread: number
  toggle: () => void
  close: () => void
  clear: () => void
}

export const useActivityStore = create<ActivityState>((set) => ({
  entries: [],
  open: false,
  unread: 0,
  toggle: () =>
    set((state) => {
      const open = !state.open
      return { open, unread: open ? 0 : state.unread }
    }),
  close: () => set({ open: false }),
  clear: () => set({ entries: [], unread: 0 }),
}))

// 失败必须被看到，其余情况不打断操作
subscribeActivity((entry) => {
  useActivityStore.setState((state) => {
    const entries = [entry, ...state.entries].slice(0, MAX_ENTRIES)
    const open = state.open || entry.phase === 'error'
    return { entries, open, unread: open ? 0 : state.unread + 1 }
  })
})
