/** 全局快捷入口：悬浮按钮 + IP 库弹窗。菜单项在这里注入业务动作。 */
import { Users } from 'lucide-react'
import { useStore } from '../../store/store'
import { reverseStore } from '../../store/reverseStore'
import { FloatingActionMenu } from '../floating'
import type { FloatingActionItem } from '../floating'
import { IpLibraryDialog } from '../reverse/IpLibraryDialog'
import { LAUNCHER_PAGES, type LauncherPageId } from './pages'

interface GlobalLauncherProps {
  page: LauncherPageId | null
  onPageChange: (page: LauncherPageId | null) => void
  onMenuOpenChange?: (open: boolean) => void
}

export function GlobalLauncher({ page, onPageChange, onMenuOpenChange }: GlobalLauncherProps) {
  const { demo } = useStore()

  const items: FloatingActionItem[] = [
    {
      id: 'ip-library',
      label: 'IP 库',
      icon: <Users className="h-5 w-5" />,
      // 演示模式下 openIpLibrary 会静默拒绝，入口必须提前禁用并说明原因
      disabled: demo,
      hint: demo ? '演示模式不支持原创 IP 库' : '打开原创 IP 库',
      onSelect: () => {
        void reverseStore.init().then(() => reverseStore.openIpLibrary())
      },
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
      <FloatingActionMenu
        ariaLabel="快捷菜单"
        items={items}
        storageKey="image-workbench-launcher-position"
        onMenuOpenChange={onMenuOpenChange}
      />
      <IpLibraryDialog />
    </>
  )
}
