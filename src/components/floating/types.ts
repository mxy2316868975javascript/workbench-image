import type { ReactNode } from 'react'

export interface FloatingActionItem {
  id: string
  label: string
  icon: ReactNode
  onSelect: () => void
  /** 禁用项不响应点击，配合 hint 说明原因 */
  disabled?: boolean
  hint?: string
  /** 当前所在页面高亮 */
  active?: boolean
}
