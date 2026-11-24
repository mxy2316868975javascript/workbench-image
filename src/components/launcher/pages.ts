/** 占位页面配置：标题、说明和图标都在这里改 */
import { Lightbulb, Workflow } from 'lucide-react'

export type LauncherPageId = 'inspiration' | 'workflow'

export interface LauncherPageConfig {
  id: LauncherPageId
  label: string
  title: string
  description: string
  icon: typeof Lightbulb
}

export const LAUNCHER_PAGES: LauncherPageConfig[] = [
  {
    id: 'inspiration',
    label: '灵感板',
    title: '灵感板',
    description: '占位页面：后续用于收集、筛选和管理灵感图片。',
    icon: Lightbulb,
  },
  {
    id: 'workflow',
    label: '工作流',
    title: '工作流',
    description: '占位页面：后续用于编排多步骤生图流程。',
    icon: Workflow,
  },
]

export function findLauncherPage(id: LauncherPageId): LauncherPageConfig | undefined {
  return LAUNCHER_PAGES.find((page) => page.id === id)
}
