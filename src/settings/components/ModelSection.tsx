import { Field, Input, Select } from '@/components/ui'
import type { ModelSettings } from '../types'
import type { SettingsErrors } from '../validate'

interface ModelSectionProps {
  settings: ModelSettings
  errors: SettingsErrors
  onUpdate: (patch: Partial<ModelSettings>) => void
  onUpdateDefaults: (patch: Partial<ModelSettings['defaults']>) => void
}

export function ModelSection({ settings, errors, onUpdate, onUpdateDefaults }: ModelSectionProps) {
  return (
    <div className="space-y-4">
      <Field
        label="端点地址"
        htmlFor="settings-base-url"
        error={errors.baseUrl}
        hint="兼容 OpenAI 协议，例如 https://api.openai.com/v1。浏览器直连需要端点允许 CORS。"
      >
        <Input
          id="settings-base-url"
          value={settings.baseUrl}
          onChange={(event) => onUpdate({ baseUrl: event.target.value })}
          placeholder="https://api.openai.com/v1"
          autoComplete="off"
          spellCheck={false}
        />
      </Field>

      <Field
        label="API Key"
        htmlFor="settings-api-key"
        hint="只保存在本机 IndexedDB，不加密；本地无鉴权的端点可以留空。"
      >
        <Input
          id="settings-api-key"
          type="password"
          value={settings.apiKey}
          onChange={(event) => onUpdate({ apiKey: event.target.value })}
          placeholder="sk-..."
          autoComplete="off"
        />
      </Field>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="模型" htmlFor="settings-model" error={errors.model}>
          <Input
            id="settings-model"
            value={settings.model}
            onChange={(event) => onUpdate({ model: event.target.value })}
            placeholder="gpt-image-1"
            autoComplete="off"
            spellCheck={false}
          />
        </Field>
        <Field label="并发数" htmlFor="settings-concurrency" error={errors.concurrency} hint="1-6 之间的整数">
          <Input
            id="settings-concurrency"
            type="number"
            min={1}
            max={6}
            step={1}
            value={settings.concurrency}
            onChange={(event) => onUpdate({ concurrency: Number(event.target.value) })}
          />
        </Field>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="默认尺寸" htmlFor="settings-size" error={errors['defaults.size']}>
          <Input
            id="settings-size"
            value={settings.defaults.size}
            onChange={(event) => onUpdateDefaults({ size: event.target.value })}
            placeholder="1024x1024"
          />
        </Field>
        <Field label="默认质量" htmlFor="settings-quality">
          <Select
            id="settings-quality"
            value={settings.defaults.quality}
            onChange={(event) =>
              onUpdateDefaults({ quality: event.target.value as ModelSettings['defaults']['quality'] })
            }
          >
            <option value="auto">auto</option>
            <option value="low">low</option>
            <option value="medium">medium</option>
            <option value="high">high</option>
          </Select>
        </Field>
        <Field label="默认背景" htmlFor="settings-background">
          <Select
            id="settings-background"
            value={settings.defaults.background}
            onChange={(event) =>
              onUpdateDefaults({ background: event.target.value as ModelSettings['defaults']['background'] })
            }
          >
            <option value="auto">auto</option>
            <option value="transparent">transparent</option>
            <option value="opaque">opaque</option>
          </Select>
        </Field>
        <Field label="输出格式" htmlFor="settings-format">
          <Select
            id="settings-format"
            value={settings.defaults.outputFormat}
            onChange={(event) =>
              onUpdateDefaults({ outputFormat: event.target.value as ModelSettings['defaults']['outputFormat'] })
            }
          >
            <option value="png">png</option>
            <option value="jpeg">jpeg</option>
            <option value="webp">webp</option>
          </Select>
        </Field>
      </div>
    </div>
  )
}
