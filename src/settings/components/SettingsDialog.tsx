import { Button, Modal } from '@/components/ui'
import { useAppStore } from '@/store/appStore'
import { useSettingsStore } from '../useSettingsStore'
import { ConnectionTest } from './ConnectionTest'
import { ModelSection } from './ModelSection'

export function SettingsDialog() {
  const open = useAppStore((state) => state.dialog === 'settings')
  const closeDialog = useAppStore((state) => state.closeDialog)
  const settings = useSettingsStore((state) => state.settings)
  const errors = useSettingsStore((state) => state.errors)
  const saving = useSettingsStore((state) => state.saving)
  const connection = useSettingsStore((state) => state.connection)
  const update = useSettingsStore((state) => state.update)
  const updateDefaults = useSettingsStore((state) => state.updateDefaults)
  const save = useSettingsStore((state) => state.save)
  const testConnection = useSettingsStore((state) => state.testConnection)
  const reset = useSettingsStore((state) => state.reset)

  const handleSave = async () => {
    const ok = await save()
    if (ok) closeDialog()
  }

  return (
    <Modal
      open={open}
      title="模型配置"
      description="保存后写入本机 IndexedDB，刷新后自动恢复。"
      onClose={closeDialog}
      widthClassName="max-w-2xl"
      footer={
        <>
          <Button variant="ghost" size="sm" onClick={reset}>
            清除配置
          </Button>
          <div className="flex-1" />
          <Button size="sm" onClick={closeDialog}>
            取消
          </Button>
          <Button variant="primary" size="sm" loading={saving} onClick={handleSave}>
            保存
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        <ModelSection settings={settings} errors={errors} onUpdate={update} onUpdateDefaults={updateDefaults} />
        <ConnectionTest state={connection} onTest={testConnection} onPickModel={(model) => update({ model })} />
      </div>
    </Modal>
  )
}
