import { Modal } from '@/components/ui'
import { APP_NAME, APP_VERSION } from '@/lib/env'
import { useAppStore } from '@/store/appStore'

const FACTS: Array<[string, string]> = [
  ['定位', '本地优先的 AI 生图工作台骨架'],
  ['技术栈', 'React 19 / Vite / TypeScript / Tailwind 4 / Zustand'],
  ['路由', 'HashRouter（静态托管零配置）'],
  ['存储', 'IndexedDB：settings、角色卡与生图草稿'],
]

export function AboutDialog() {
  const open = useAppStore((state) => state.dialog === 'about')
  const closeDialog = useAppStore((state) => state.closeDialog)

  return (
    <Modal open={open} title="关于" description={`${APP_NAME} v${APP_VERSION}`} onClose={closeDialog}>
      <dl className="grid grid-cols-[72px_1fr] gap-y-2.5 text-xs">
        {FACTS.map(([label, value]) => (
          <div key={label} className="col-span-2 grid grid-cols-subgrid">
            <dt className="text-ink-3">{label}</dt>
            <dd className="text-ink-2">{value}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-5 border-t border-line pt-3 text-[11px] leading-5 text-ink-3">
        技能运行页、角色卡资产库和生图工具已可用；端点来自 .env，任务队列、产品图层与批量导出尚未接入。
      </p>
    </Modal>
  )
}
