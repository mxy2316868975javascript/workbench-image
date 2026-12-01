import { Modal } from '@/components/ui'
import { describeEndpoint, ENDPOINTS, isEndpointConfigured } from '@/lib/endpoints'
import { APP_NAME, APP_VERSION } from '@/lib/env'
import { useAppStore } from '@/store/appStore'

export function AboutDialog() {
  const open = useAppStore((state) => state.dialog === 'about')
  const closeDialog = useAppStore((state) => state.closeDialog)

  const rows: Array<[string, string]> = [
    ['图片端点', `${describeEndpoint(ENDPOINTS.image.baseUrl)} · ${ENDPOINTS.image.model || '未配置'}`],
    ['文本端点', `${describeEndpoint(ENDPOINTS.text.baseUrl)} · ${ENDPOINTS.text.model || '未配置'}`],
    ['参考图模式', ENDPOINTS.image.refMode],
    ['本地存储', 'IndexedDB（角色卡、参考图、漫画草稿自动保存）'],
  ]

  const allReady = isEndpointConfigured(ENDPOINTS.image) && isEndpointConfigured(ENDPOINTS.text)

  return (
    <Modal open={open} title={APP_NAME} description={`版本 v${APP_VERSION}`} onClose={closeDialog}>
      <dl className="grid grid-cols-[84px_1fr] gap-y-3 text-xs">
        {rows.map(([label, value]) => (
          <div key={label} className="col-span-2 grid grid-cols-subgrid items-baseline">
            <dt className="text-ink-3">{label}</dt>
            <dd className="break-all text-ink-2">{value}</dd>
          </div>
        ))}
      </dl>
      {!allReady ? (
        <p className="mt-4 rounded-lg border border-warn/30 bg-warn-soft px-3 py-2 text-[11px] leading-5 text-warn">
          部分模型端点未就绪，请在项目根目录 `.env` 配置后重启开发服。
        </p>
      ) : null}
    </Modal>
  )
}
