/** 反推设置：独立视觉模型端点，与生图/漫画文本端点解耦 */
import { useEffect, useState } from 'react'
import { PlugZap } from 'lucide-react'
import { reverseStore, useReverseStore } from '../../store/reverseStore'
import { fetchModels } from '../../lib/connection'
import type { VisionSettings } from '../../lib/types'
import { Button, Field, Modal } from '../ui'

type TestState = { status: 'idle' | 'testing' | 'ok' | 'error'; message?: string }

export function VisionSettingsDialog() {
  const { settings, settingsOpen } = useReverseStore()
  const [draft, setDraft] = useState<VisionSettings>(settings)
  const [test, setTest] = useState<TestState>({ status: 'idle' })

  useEffect(() => {
    if (settingsOpen) {
      setDraft(settings)
      setTest({ status: 'idle' })
    }
  }, [settingsOpen, settings])

  const testConnection = async () => {
    setTest({ status: 'testing' })
    const probe = await fetchModels(draft.visionBaseUrl, draft.visionApiKey)
    if (probe.status === 'ok') {
      setTest({
        status: 'ok',
        message: probe.models.length ? `连接正常，可用模型：${probe.models.join('、')}` : '连接正常',
      })
      return
    }
    if (probe.status === 'unknown') {
      setTest({ status: 'ok', message: '端点可达，但未提供模型列表；模型必须支持图片输入' })
      return
    }
    setTest({ status: 'error', message: `连接失败：${probe.message ?? '未知错误'}` })
  }

  return (
    <Modal
      open={settingsOpen}
      onClose={() => reverseStore.closeSettings()}
      title="反推设置"
      width="max-w-lg"
    >
      <div className="flex flex-col gap-4">
        <div className="rounded-lg bg-subtle px-3 py-2.5 text-xs leading-relaxed text-ink-2">
          反推需要支持图片输入的视觉模型，走 <code>/chat/completions</code>。它和生图端点、漫画文本端点互不影响。
        </div>

        <Field label="视觉端点" hint="必须兼容 OpenAI chat/completions，模型需支持 image_url">
          <input
            value={draft.visionBaseUrl}
            onChange={(e) => setDraft({ ...draft, visionBaseUrl: e.target.value })}
            placeholder="/api/relay-vision/v1 或 https://api.example.com/v1"
            className="p-2.5 text-[13px]"
          />
        </Field>

        <Field label="视觉端点密钥">
          <input
            type="password"
            value={draft.visionApiKey}
            onChange={(e) => setDraft({ ...draft, visionApiKey: e.target.value })}
            placeholder="sk-…（仅存本浏览器 IndexedDB）"
            className="p-2.5 text-[13px]"
          />
        </Field>

        <Field label="视觉模型" hint="例如 gpt-4o-mini、qwen-vl-max 等支持图片输入的模型">
          <input
            value={draft.visionModel}
            onChange={(e) => setDraft({ ...draft, visionModel: e.target.value })}
            placeholder="gpt-4o-mini"
            className="p-2.5 text-[13px]"
          />
        </Field>

        <div className="flex items-center gap-2">
          <Button variant="default" onClick={() => void testConnection()} disabled={test.status === 'testing'}>
            <PlugZap className="h-4 w-4" />
            {test.status === 'testing' ? '测试中…' : '测试连接'}
          </Button>
          {test.status === 'ok' && <span className="text-xs text-success">{test.message}</span>}
          {test.status === 'error' && <span className="text-xs text-danger break-all">{test.message}</span>}
        </div>

        <div className="flex justify-end gap-2 border-t border-line pt-3">
          <Button variant="ghost" onClick={() => reverseStore.closeSettings()}>取消</Button>
          <Button
            variant="primary"
            disabled={!draft.visionBaseUrl.trim() || !draft.visionModel.trim()}
            onClick={() => void reverseStore.saveSettings({ ...draft, visionBaseUrl: draft.visionBaseUrl.trim() })}
          >
            保存
          </Button>
        </div>
      </div>
    </Modal>
  )
}
