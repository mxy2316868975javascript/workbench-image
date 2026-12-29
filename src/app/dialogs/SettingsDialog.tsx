import { Eye, EyeOff } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Button, Field, IconButton, Input, Modal, Select } from '@/components/ui'
import { cn } from '@/lib/cn'
import {
  type AppEndpoints,
  type EndpointErrors,
  getEndpoints,
  hasEndpointErrors,
  validateEndpoints,
} from '@/lib/endpoints'
import { type EndpointTestResult, testImageEndpoint, testTextEndpoint } from '@/lib/endpointTest'
import { useAppStore } from '@/store/appStore'
import { resetEndpoints, saveEndpoints, useEndpoints } from '@/store/endpointStore'

const EMPTY_ERRORS: EndpointErrors = { image: {}, text: {} }

type TestTarget = 'image' | 'text'

function copyEndpoints(source: AppEndpoints): AppEndpoints {
  return {
    image: { ...source.image },
    text: { ...source.text },
  }
}

export function SettingsDialog() {
  const open = useAppStore((state) => state.dialog === 'settings')
  const closeDialog = useAppStore((state) => state.closeDialog)
  const pushToast = useAppStore((state) => state.pushToast)
  const current = useEndpoints()

  const [draft, setDraft] = useState<AppEndpoints>(() => copyEndpoints(getEndpoints()))
  const [errors, setErrors] = useState<EndpointErrors>(EMPTY_ERRORS)
  const [formError, setFormError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [showImageKey, setShowImageKey] = useState(false)
  const [showTextKey, setShowTextKey] = useState(false)
  const [testing, setTesting] = useState<TestTarget | null>(null)
  const [testResults, setTestResults] = useState<Partial<Record<TestTarget, EndpointTestResult>>>({})

  useEffect(() => {
    if (!open) return
    setDraft(copyEndpoints(getEndpoints()))
    setErrors(EMPTY_ERRORS)
    setFormError(null)
    setSaving(false)
    setShowImageKey(false)
    setShowTextKey(false)
    setTesting(null)
    setTestResults({})
  }, [open])

  useEffect(() => {
    if (!open) return
    setDraft(copyEndpoints(current))
  }, [open, current])

  function updateImage(patch: Partial<AppEndpoints['image']>) {
    setDraft((prev) => ({ ...prev, image: { ...prev.image, ...patch } }))
    setTestResults((prev) => ({ ...prev, image: undefined }))
  }

  function updateText(patch: Partial<AppEndpoints['text']>) {
    setDraft((prev) => ({ ...prev, text: { ...prev.text, ...patch } }))
    setTestResults((prev) => ({ ...prev, text: undefined }))
  }

  async function handleTest(target: TestTarget) {
    const nextErrors = validateEndpoints(draft)
    setErrors(nextErrors)
    setFormError(null)
    if (Object.keys(nextErrors[target]).length > 0) return

    setTesting(target)
    setTestResults((prev) => ({ ...prev, [target]: undefined }))
    try {
      const result = target === 'image' ? await testImageEndpoint(draft.image) : await testTextEndpoint(draft.text)
      setTestResults((prev) => ({ ...prev, [target]: result }))
    } finally {
      setTesting(null)
    }
  }

  async function handleSave() {
    const nextErrors = validateEndpoints(draft)
    setErrors(nextErrors)
    setFormError(null)
    if (hasEndpointErrors(nextErrors)) return

    setSaving(true)
    try {
      await saveEndpoints(draft)
      closeDialog()
      pushToast('success', '端点配置已保存')
    } catch (error) {
      setFormError(error instanceof Error ? error.message : '保存失败，请稍后重试')
    } finally {
      setSaving(false)
    }
  }

  async function handleReset() {
    setSaving(true)
    setFormError(null)
    try {
      await resetEndpoints()
      closeDialog()
      pushToast('success', '已恢复 .env 默认端点')
    } catch (error) {
      setFormError(error instanceof Error ? error.message : '恢复默认失败，请稍后重试')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open={open}
      title="端点设置"
      description="页面配置优先于 .env 默认值，仅保存在本机浏览器。"
      onClose={closeDialog}
      closeDisabled={saving}
      widthClassName="max-w-xl"
      footer={
        <>
          <Button variant="ghost" className="mr-auto" disabled={saving} onClick={() => void handleReset()}>
            恢复 .env 默认
          </Button>
          <Button variant="secondary" disabled={saving} onClick={closeDialog}>
            取消
          </Button>
          <Button variant="primary" loading={saving} onClick={() => void handleSave()}>
            保存
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        <section className="flex flex-col gap-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-xs font-semibold text-ink">图片端点</h3>
              <p className="mt-0.5 text-[11px] leading-4 text-ink-3">用于双格重绘、链接配图、角色卡与美甲生图。</p>
            </div>
            <Button
              size="sm"
              variant="secondary"
              loading={testing === 'image'}
              disabled={saving || testing !== null}
              onClick={() => void handleTest('image')}
            >
              测试连接
            </Button>
          </div>
          <Field
            label="Base URL"
            htmlFor="settings-image-base-url"
            error={errors.image.baseUrl}
            hint="可填 /api/relay/v1 走本地代理，或 http(s):// 绝对地址直连。"
          >
            <Input
              id="settings-image-base-url"
              data-dialog-initial-focus
              value={draft.image.baseUrl}
              placeholder="/api/relay/v1"
              onChange={(event) => updateImage({ baseUrl: event.target.value })}
            />
          </Field>
          <Field label="模型" htmlFor="settings-image-model" error={errors.image.model}>
            <Input
              id="settings-image-model"
              value={draft.image.model}
              placeholder="gpt-image-2.6"
              onChange={(event) => updateImage({ model: event.target.value })}
            />
          </Field>
          <Field
            label="API Key"
            htmlFor="settings-image-api-key"
            hint="留空时同源 /api/relay* 继续由本地代理注入 .env Key；绝对地址直连需填写。"
          >
            <div className="flex items-center gap-2">
              <Input
                id="settings-image-api-key"
                type={showImageKey ? 'text' : 'password'}
                value={draft.image.apiKey ?? ''}
                placeholder="留空使用代理注入的 Key"
                autoComplete="off"
                onChange={(event) => updateImage({ apiKey: event.target.value })}
              />
              <IconButton
                label={showImageKey ? '隐藏图片端点 Key' : '显示图片端点 Key'}
                size="md"
                onClick={() => setShowImageKey((value) => !value)}
              >
                {showImageKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </IconButton>
            </div>
          </Field>
          <Field label="参考图模式" htmlFor="settings-image-ref-mode" error={errors.image.refMode}>
            <Select
              id="settings-image-ref-mode"
              value={draft.image.refMode}
              onChange={(event) =>
                updateImage({ refMode: event.target.value === 'generations' ? 'generations' : 'edits' })
              }
            >
              <option value="edits">edits（/images/edits multipart，默认）</option>
              <option value="generations">generations（JSON image 数组）</option>
            </Select>
          </Field>
          {testResults.image ? (
            <p
              role="status"
              className={cn(
                'rounded-lg border px-3 py-2 text-[11px] leading-5',
                testResults.image.ok
                  ? 'border-success/30 bg-success/10 text-success'
                  : 'border-danger/30 bg-danger/10 text-danger',
              )}
            >
              {testResults.image.message}
            </p>
          ) : null}
        </section>

        <section className="flex flex-col gap-3 border-t border-line pt-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-xs font-semibold text-ink">文本端点</h3>
              <p className="mt-0.5 text-[11px] leading-4 text-ink-3">用于文案生成、OCR、QA、角色分析与分镜。</p>
            </div>
            <Button
              size="sm"
              variant="secondary"
              loading={testing === 'text'}
              disabled={saving || testing !== null}
              onClick={() => void handleTest('text')}
            >
              测试连接
            </Button>
          </div>
          <Field label="Base URL" htmlFor="settings-text-base-url" error={errors.text.baseUrl}>
            <Input
              id="settings-text-base-url"
              value={draft.text.baseUrl}
              placeholder="/api/relay-text/v1"
              onChange={(event) => updateText({ baseUrl: event.target.value })}
            />
          </Field>
          <Field label="模型" htmlFor="settings-text-model" error={errors.text.model}>
            <Input
              id="settings-text-model"
              value={draft.text.model}
              placeholder="deepseek-v4.1-flash"
              onChange={(event) => updateText({ model: event.target.value })}
            />
          </Field>
          <Field
            label="API Key"
            htmlFor="settings-text-api-key"
            hint="留空时同源 /api/relay* 继续由本地代理注入 .env Key；绝对地址直连需填写。"
          >
            <div className="flex items-center gap-2">
              <Input
                id="settings-text-api-key"
                type={showTextKey ? 'text' : 'password'}
                value={draft.text.apiKey ?? ''}
                placeholder="留空使用代理注入的 Key"
                autoComplete="off"
                onChange={(event) => updateText({ apiKey: event.target.value })}
              />
              <IconButton
                label={showTextKey ? '隐藏文本端点 Key' : '显示文本端点 Key'}
                size="md"
                onClick={() => setShowTextKey((value) => !value)}
              >
                {showTextKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </IconButton>
            </div>
          </Field>
          {testResults.text ? (
            <p
              role="status"
              className={cn(
                'rounded-lg border px-3 py-2 text-[11px] leading-5',
                testResults.text.ok
                  ? 'border-success/30 bg-success/10 text-success'
                  : 'border-danger/30 bg-danger/10 text-danger',
              )}
            >
              {testResults.text.message}
            </p>
          ) : null}
        </section>

        <div className="rounded-lg border border-line bg-subtle/35 px-3 py-2 text-[11px] leading-5 text-ink-3">
          API Key 只保存在本机浏览器 IndexedDB，不写入草稿、导出包或调用日志；共享浏览器请勿保存长期 Key。
          绝对地址由浏览器直连，需要端点允许跨域（CORS）；同源 /api/relay* 仍由 dev/preview 代理转发并注入 .env Key。
        </div>

        {formError ? (
          <p className="rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-[11px] leading-5 text-danger">
            {formError}
          </p>
        ) : null}
      </div>
    </Modal>
  )
}
