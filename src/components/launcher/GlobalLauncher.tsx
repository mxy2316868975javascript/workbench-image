/** 全局快捷入口：悬浮按钮。菜单项在这里注入业务动作。 */
import { Shirt, Users } from 'lucide-react'
import { store, useStoreSelector } from '../../store/store'
import { FloatingActionMenu } from '../floating'
import type { FloatingActionItem } from '../floating'
import { LAUNCHER_PAGES, type LauncherPageId } from './pages'

interface GlobalLauncherProps {
  page: LauncherPageId | null
  onPageChange: (page: LauncherPageId | null) => void
  onMenuOpenChange?: (open: boolean) => void
}

export function GlobalLauncher({ page, onPageChange, onMenuOpenChange }: GlobalLauncherProps) {
  const demo = useStoreSelector((state) => state.demo)
  const logDrawer = useStoreSelector((state) => state.logDrawer)

  const items: FloatingActionItem[] = [
    {
      id: 'garment',
      label: '服装拆解',
      icon: <Shirt className="h-5 w-5" />,
      disabled: demo,
      hint: demo ? '演示模式不支持服装拆解' : '打开服装拆解工作区',
      onSelect: () => store.setWorkspace('garment'),
    },
    {
      id: 'ip-studio',
      label: 'IP 库',
      icon: <Users className="h-5 w-5" />,
      disabled: demo,
      hint: demo ? '演示模式不支持 IP 库' : '打开 IP 库与模板',
      onSelect: () => store.setWorkspace('ip'),
    },
    ...LAUNCHER_PAGES.map((config) => {
      const Icon = config.icon
      return {
        id: config.id,
        label: config.label,
        icon: <Icon className="h-5 w-5" />,
        active: page === config.id,
        onSelect: () => onPageChange(config.id),
      }
    }),
  ]

  return (
    <>
      {/* 日志抽屉展开时让出右下角，避免悬浮按钮遮挡操作日志工具栏 */}
      {logDrawer === 'collapsed' && (
        <FloatingActionMenu
          ariaLabel="快捷菜单"
          items={items}
          storageKey="image-workbench-launcher-position"
          onMenuOpenChange={onMenuOpenChange}
        />
      )}
    </>
  )
}
