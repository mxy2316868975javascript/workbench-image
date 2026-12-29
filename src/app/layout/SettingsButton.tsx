import { Settings } from 'lucide-react'
import { IconButton } from '@/components/ui'
import { cn } from '@/lib/cn'
import { useAppStore } from '@/store/appStore'

/** 桌面端页头右上角设置入口；移动端由 AppRail 顶部 header 提供。 */
export function SettingsButton({ size = 'md', className }: { size?: 'sm' | 'md'; className?: string }) {
  const openDialog = useAppStore((state) => state.openDialog)
  return (
    <IconButton
      label="设置"
      size={size}
      className={cn('hidden md:inline-flex', className)}
      onClick={() => openDialog('settings')}
    >
      <Settings className="h-4 w-4" strokeWidth={1.8} />
    </IconButton>
  )
}
