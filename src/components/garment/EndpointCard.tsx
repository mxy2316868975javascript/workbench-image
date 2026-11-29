/** 服装拆解端点设置：只影响视觉拆解与改款文案，不参与生图 */
import { useEffect, useState } from 'react'
import { PlugZap, Save } from 'lucide-react'
import { garmentStore, useGarmentStore } from '../../store/garmentStore'
import { Badge, Button, Field } from '../ui'
import type { GarmentSettings } from '../../lib/garment/types'

function ProbeLine({ label, result }: { label: string; result?: { ok: boolean; message: string; durationMs: number } }) {
  if (!result) return null
  return (
    <div className="flex items-start gap-2 rounded-lg border border-line bg-subtle/40 px-2.5 py-2">
      <Badge tone={result.ok ? 'success' : 'danger'}>{label}</Badge>
      <div className="min-w-0 flex-1">
        <p className="break-all text-[11px] leading-relaxed text-ink-2">{result.message}</p>
        <p className="text-[10px] text-ink-3">{result.durationMs > 0 ? `${Math.round(result.durationMs / 100) / 10}s` : ''}</p>
      </div>
    </div>
  )
}

export function EndpointCard() {
  const { settings, settingsTesting, probe } = useGarmentStore()
  const [draft, setDraft] = useState<GarmentSettings>(settings)

  useEffect(() => {
    setDraft(settings)
  }, [settings])

  const missing = !draft.baseUrl.trim() || !draft.model.trim()

  return (
    <div className="flex flex-col gap-3">
      <div className="rounded-lg bg-subtle px-3 py-2.5 text-[11px] leading-relaxed text-ink-2">
        这里配置的模型只用于「拆解」和「改款方案」，需要支持图片输入。部件图和改款图的生成仍走顶栏「设置」里的主生图端点。
        默认值来自 <code>.env.local</code> 的 <code>VITE_GARMENT_*</code>，保存后写入本机 IndexedDB。
      </div>

      <Field label="端点地址" hint="OpenAI 兼容，结尾到 /v1">
        <input
          value={draft.baseUrl}
          onChange={(event) => setDraft({ ...draft, baseUrl: event.target.value })}
          placeholder="/api/relay-garment/v1 或 https://api.example.com/v1"
          className="p-2.5 text-[13px]"
        />
      </Field>
      <Field label="密钥" hint="只存本机 IndexedDB">
        <input
          type="password"
          value={draft.apiKey}
          onChange={(event) => setDraft({ ...draft, apiKey: event.target.value })}
          placeholder="sk-…"
          className="p-2.5 text-[13px]"
        />
      </Field>
      <Field label="模型" hint="必须支持 image_url 图片输入">
        <input
          value={draft.model}
          onChange={(event) => setDraft({ ...draft, model: event.target.value })}
          placeholder="例如 gemini-4-argon"
          className="p-2.5 text-[13px]"
        />
      </Field>

      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="default"
          disabled={settingsTesting || missing}
          onClick={() => void garmentStore.testSettings(draft)}
        >
          <PlugZap className="h-4 w-4" />
          {settingsTesting ? '测试中…' : '测试文本与图片输入'}
        </Button>
        <Button variant="primary" disabled={settingsTesting || missing} onClick={() => void garmentStore.saveSettings(draft)}>
          <Save className="h-4 w-4" /> 保存
        </Button>
        {missing && <span className="text-[11px] text-danger">地址和模型必填</span>}
      </div>

      <ProbeLine label="文本" result={probe?.text} />
      <ProbeLine label="图片" result={probe?.image} />
      {probe && !probe.image.ok && (
        <p className="rounded-lg bg-warn-soft px-2.5 py-2 text-[11px] leading-relaxed text-warn">
          图片探针没有通过：这个模型可能不接受 <code>image_url</code>。拆解需要图片输入，请换一个多模态模型。
        </p>
      )}
    </div>
  )
}
