/** 右侧参数栏：提示词、参考图、尺寸/质量/张数与高级参数。 */

import { Button, Field, Input, Select, Textarea } from '@/components/ui'
import {
  DRAW_BACKGROUNDS,
  DRAW_OUTPUT_FORMATS,
  DRAW_QUALITIES,
  DRAW_SIZES,
  type DrawForm,
  type DrawReference,
} from '@/lib/draw/types'
import { ReferencePicker } from './ReferencePicker'

interface PromptPanelProps {
  form: DrawForm
  references: DrawReference[]
  streaming: boolean
  saving: boolean
  endpointReady: boolean
  onChange: (patch: Partial<DrawForm>) => void
  onAddReferences: (references: DrawReference[]) => void
  onRemoveReference: (id: string) => void
  onGenerate: () => void
  onStop: () => void
}

const SIZE_LABELS: Record<(typeof DRAW_SIZES)[number], string> = {
  '1024x1024': '1024×1024 方形',
  '1536x1024': '1536×1024 横版',
  '1024x1536': '1024×1536 竖版',
}

const QUALITY_LABELS: Record<(typeof DRAW_QUALITIES)[number], string> = {
  high: '精细 high',
  medium: '标准 medium',
  low: '快速 low',
  auto: '自动 auto',
}

const FORMAT_LABELS: Record<(typeof DRAW_OUTPUT_FORMATS)[number], string> = {
  png: 'PNG',
  jpeg: 'JPEG',
  webp: 'WebP',
}

const BACKGROUND_LABELS: Record<(typeof DRAW_BACKGROUNDS)[number], string> = {
  auto: '自动 auto',
  transparent: '透明 transparent',
  opaque: '不透明 opaque',
}

export function PromptPanel({
  form,
  references,
  streaming,
  saving,
  endpointReady,
  onChange,
  onAddReferences,
  onRemoveReference,
  onGenerate,
  onStop,
}: PromptPanelProps) {
  const canGenerate = endpointReady && !streaming && form.prompt.trim().length > 0

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4">
        <Field label="提示词" htmlFor="draw-prompt" hint="描述画面主体、场景、构图、光线和风格；留空无法生成。">
          <Textarea
            id="draw-prompt"
            value={form.prompt}
            onChange={(event) => onChange({ prompt: event.target.value })}
            placeholder="例如：清晨的海边灯塔，薄雾，低角度广角镜头，电影感冷暖对比，细节丰富"
            className="min-h-32 resize-y text-sm leading-5"
            disabled={streaming}
          />
        </Field>

        <ReferencePicker
          references={references}
          disabled={streaming}
          onAdd={onAddReferences}
          onRemove={onRemoveReference}
        />

        <div className="grid grid-cols-2 gap-3">
          <Field label="尺寸" htmlFor="draw-size">
            <Select
              id="draw-size"
              value={form.size}
              disabled={streaming}
              onChange={(event) => onChange({ size: event.target.value as DrawForm['size'] })}
            >
              {DRAW_SIZES.map((size) => (
                <option key={size} value={size}>
                  {SIZE_LABELS[size]}
                </option>
              ))}
            </Select>
          </Field>

          <Field label="质量" htmlFor="draw-quality">
            <Select
              id="draw-quality"
              value={form.quality}
              disabled={streaming}
              onChange={(event) => onChange({ quality: event.target.value as DrawForm['quality'] })}
            >
              {DRAW_QUALITIES.map((quality) => (
                <option key={quality} value={quality}>
                  {QUALITY_LABELS[quality]}
                </option>
              ))}
            </Select>
          </Field>

          <Field label="张数" htmlFor="draw-count">
            <Select
              id="draw-count"
              value={form.count}
              disabled={streaming}
              onChange={(event) => onChange({ count: Number(event.target.value) })}
            >
              {[1, 2, 3, 4].map((count) => (
                <option key={count} value={count}>
                  {count} 张
                </option>
              ))}
            </Select>
          </Field>

          <Field label="输出格式" htmlFor="draw-format">
            <Select
              id="draw-format"
              value={form.outputFormat}
              disabled={streaming}
              onChange={(event) => onChange({ outputFormat: event.target.value as DrawForm['outputFormat'] })}
            >
              {DRAW_OUTPUT_FORMATS.map((format) => (
                <option key={format} value={format}>
                  {FORMAT_LABELS[format]}
                </option>
              ))}
            </Select>
          </Field>
        </div>

        <details className="rounded-xl border border-line bg-bg/50 px-3.5 py-2.5">
          <summary className="cursor-pointer text-xs text-ink-2">高级参数：负向词 / seed / 背景</summary>
          <div className="mt-3 space-y-3">
            <Field label="负向词" htmlFor="draw-negative" hint="按 negative_prompt 发送；部分中转可能忽略。">
              <Textarea
                id="draw-negative"
                value={form.negativePrompt}
                disabled={streaming}
                onChange={(event) => onChange({ negativePrompt: event.target.value })}
                placeholder="例如：文字、水印、签名、畸形肢体、多余手指"
                className="min-h-20 resize-y text-xs"
              />
            </Field>

            <div className="grid grid-cols-2 gap-3">
              <Field label="seed" htmlFor="draw-seed-mode">
                <Select
                  id="draw-seed-mode"
                  value={form.seedMode}
                  disabled={streaming}
                  onChange={(event) => onChange({ seedMode: event.target.value === 'fixed' ? 'fixed' : 'random' })}
                >
                  <option value="random">随机</option>
                  <option value="fixed">固定</option>
                </Select>
              </Field>

              {form.seedMode === 'fixed' ? (
                <Field label="seed 值" htmlFor="draw-seed">
                  <Input
                    id="draw-seed"
                    type="number"
                    min={0}
                    className="font-mono text-xs"
                    value={form.seed ?? ''}
                    disabled={streaming}
                    onChange={(event) => {
                      const raw = event.target.value.trim()
                      onChange({ seed: raw ? Math.max(0, Math.trunc(Number(raw))) : null })
                    }}
                  />
                </Field>
              ) : null}
            </div>

            <Field label="背景" htmlFor="draw-background">
              <Select
                id="draw-background"
                value={form.background}
                disabled={streaming}
                onChange={(event) => onChange({ background: event.target.value as DrawForm['background'] })}
              >
                {DRAW_BACKGROUNDS.map((background) => (
                  <option key={background} value={background}>
                    {BACKGROUND_LABELS[background]}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
        </details>
      </div>

      <div className="space-y-2 border-t border-line bg-panel/80 p-4">
        {!endpointReady ? (
          <p className="rounded-lg border border-warn/40 bg-warn-soft px-3 py-2 text-[11px] leading-4 text-warn">
            图片端点未配置。请在 .env 设置 VITE_DEFAULT_BASE_URL 和 VITE_DEFAULT_MODEL，并重启开发服务。
          </p>
        ) : null}

        {streaming ? (
          <Button variant="secondary" className="w-full" onClick={onStop}>
            停止生成
          </Button>
        ) : null}

        <Button
          variant="primary"
          size="lg"
          className="w-full"
          loading={streaming}
          disabled={!canGenerate}
          onClick={onGenerate}
        >
          {streaming ? '生成中…' : '生成图片'}
        </Button>

        <p className="text-center text-[11px] text-ink-3">
          {saving ? '正在保存到历史…' : `由 ${form.quality} 质量 · ${form.count} 张 · ${form.size}`}
        </p>
      </div>
    </div>
  )
}
