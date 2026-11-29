/** 反推设置：视觉端点可选，文本端点自动复用正文配图设置 */
import { useEffect, useState } from 'react'
import { ExternalLink, PlugZap } from 'lucide-react'
import { reverseStore, useReverseStore } from '../../store/reverseStore'
import { store } from '../../store/store'
import { illustrationStore } from '../../store/illustrationStore'
import type { VisionSettings } from '../../lib/types'
import { Badge, Button, Field, Modal } from '../ui'

type TestState = { status: 'idle' | 'testing' | 'ok' | 'error'; message?: string }

export function VisionSettingsDialog() {
  const {
    settings,
    settingsOpen,
    effectiveModel,
    effectiveModelSource,
  } = useReverseStore()
  const [draft, setDraft] = useState<VisionSettings>(settings)
  const [test, setTest] = useState<TestState>({ status: 'idle' })
  const [imageTest, setImageTest] = useState<TestState>({ status: 'idle' })
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (settingsOpen) {
      setDraft(settings)
      setTest({ status: 'idle' })
      setImageTest({ status: 'idle' })
    }
  }, [settingsOpen, settings])

  const testConnection = async () => {
    setTest({ status: 'testing' })
    const result = await reverseStore.testEffectiveModel()
    setTest({ status: result.ok ? 'ok' : 'error', message: result.message })
  }

  const testImage = async () => {
    setImageTest({ status: 'testing' })
    const result = await reverseStore.testImageInput()
    setImageTest({ status: result.ok ? 'ok' : 'error', message: result.message })
  }

  const save = async (next: VisionSettings) => {
    setSaving(true)
    try {
      await reverseStore.saveSettings({ ...next, visionBaseUrl: next.visionBaseUrl.trim(), visionModel: next.visionModel.trim() })
    } catch (err) {
      setTest({ status: 'error', message: err instanceof Error ? err.message : String(err) })
    } finally {
      setSaving(false)
    }
  }

  const openTextSettings = () => {
    reverseStore.closeSettings()
    store.setWorkspace('manga')
    illustrationStore.openSettings()
  }

  return (
    <Modal
      open={settingsOpen}
      onClose={() => reverseStore.closeSettings()}
      title="反推设置"
      width="max-w-lg"
    >
      <div className="flex flex-col gap-4">
        <div className="rounded-lg border border-line bg-subtle/40 px-3 py-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-ink-3">当前实际反推模型</span>
            <Badge tone={effectiveModel ? 'success' : 'warn'}>{effectiveModel || '未配置'}</Badge>
          </div>
          <p className="mt-1 text-[11px] leading-relaxed text-ink-3">
            {effectiveModelSource === 'text'
              ? '来自「正文配图」设置里的文本端点，图片分析自动回退到这里。'
              : effectiveModelSource === 'vision'
                ? '来自下面配置的视觉端点。'
                : '还没有可用模型：可以配置下面的视觉端点，或在「正文配图」设置里配置文本模型。'}
          </p>
          <Button variant="ghost" size="xs" className="mt-1.5" onClick={openTextSettings}>
            <ExternalLink className="h-3 w-3" /> 修改文本模型
          </Button>
        </div>

        <div className="rounded-lg bg-subtle px-3 py-2.5 text-xs leading-relaxed text-ink-2">
          视觉端点可选，走 <code>/chat/completions</code>，整组反推会一次发送多张图片。没有配置视觉模型，或本地 <code>/api/relay-vision</code> 没有设置 <code>RELAY_TARGET_VISION</code> 时，会直接使用「正文配图」文本端点，不会先发一个 404 请求。文章策划始终使用文本端点。
        </div>

        <Field label="视觉端点" hint="留空或本地 relay 未启用时自动用文本端点">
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

        <Field label="视觉模型" hint="留空则只使用文本模型">
          <input
            value={draft.visionModel}
            onChange={(e) => setDraft({ ...draft, visionModel: e.target.value })}
            placeholder="例如 gpt-4o、qwen-vl-max"
            className="p-2.5 text-[13px]"
          />
        </Field>

        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="default" onClick={() => void testConnection()} disabled={test.status === 'testing'}>
              <PlugZap className="h-4 w-4" />
              {test.status === 'testing' ? '测试中…' : '测试当前模型'}
            </Button>
            <Button variant="default" onClick={() => void testImage()} disabled={imageTest.status === 'testing'}>
              <PlugZap className="h-4 w-4" />
              {imageTest.status === 'testing' ? '测试中…' : '测试图片输入'}
            </Button>
          </div>
          {test.status === 'ok' && <span className="text-xs text-success">{test.message}</span>}
          {test.status === 'error' && <span className="whitespace-pre-line break-words text-xs text-danger">{test.message}</span>}
          {imageTest.status === 'ok' && <span className="text-xs text-success">{imageTest.message}</span>}
          {imageTest.status === 'error' && (
            <span className="whitespace-pre-line break-words text-xs text-danger">{imageTest.message}</span>
          )}
        </div>
        <p className="-mt-2 text-[10px] leading-relaxed text-ink-3">
          「测试当前模型」只验证文本调用能否走通；「测试图片输入」会真的发一张 64×64 红图。图片测试失败，说明这个模型不收
          image_url，一起反推也不会成功。
        </p>

        <div className="flex flex-wrap justify-end gap-2 border-t border-line pt-3">
          <Button
            variant="ghost"
            disabled={saving}
            onClick={() => void save({ ...draft, visionModel: '', visionApiKey: '' })}
            title="清空视觉模型，反推自动使用正文配图文本模型"
          >
            改用文本端点
          </Button>
          <Button variant="ghost" onClick={() => reverseStore.closeSettings()}>取消</Button>
          <Button variant="primary" disabled={saving} onClick={() => void save(draft)}>
            {saving ? '保存中…' : '保存'}
          </Button>
        </div>
      </div>
    </Modal>
  )
}
