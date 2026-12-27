import { Badge, Button, Field, Input, Select, Textarea } from '@/components/ui'
import { NAIL_LENGTHS, NAIL_PLATFORMS, NAIL_SHAPES, NAIL_SIZE_SYSTEMS } from '@/lib/nail/presets'
import { useNailWorkflow } from '../useNailWorkflow'

export function NailSpecForm() {
  const draft = useNailWorkflow((state) => state.draft)
  const running = useNailWorkflow((state) => state.running)
  const updateDraft = useNailWorkflow((state) => state.updateDraft)
  const updateSpec = useNailWorkflow((state) => state.updateSpec)
  const updateCopy = useNailWorkflow((state) => state.updateCopy)
  const clearConcept = useNailWorkflow((state) => state.clearConcept)
  const concept = draft.concept
  const conceptLocked = concept !== null
  const tagsText = draft.copy.tags.join(', ')

  const commitTags = (value: string) => {
    const tags = Array.from(
      new Set(
        value
          .split(/[,，\n]/)
          .map((tag) => tag.replace(/^#+/, '').trim())
          .filter(Boolean),
      ),
    )
    updateCopy({ tags })
  }

  return (
    <section className="rounded-2xl border border-line bg-panel/70 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-ink">款式与商品信息</h2>
          <p className="mt-0.5 text-[11px] text-ink-3">
            这些信息会进入图片提示词和导出规格；不上传素材时按这里的规格生成概念款，修改后建议重新生成对应图片。
          </p>
        </div>
        <Badge tone={draft.mode === 'listing' ? 'accent' : 'info'}>
          {draft.mode === 'listing' ? '上新图包' : '定制预览'}
        </Badge>
      </div>

      {concept ? (
        <div className="mt-3 rounded-xl border border-accent/35 bg-accent-soft/35 px-3.5 py-2.5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-ink">
                AI 构思概念（英文产出）
                <span className="font-mono text-[11px] text-ink-3">{concept.code}</span>
                <Badge tone="accent">{concept.name}</Badge>
              </p>
              <p className="mt-1 text-[11px] leading-4 text-ink-2">
                {concept.style}
                。以下甲型、尺码、配色、风格、装饰、款式描述与备注由概念只读提供；点「转为手动编辑」后可自由修改。
              </p>
            </div>
            <Button
              size="sm"
              variant="ghost"
              disabled={running}
              onClick={clearConcept}
              title="清空构思概念并改为自由文本描述"
            >
              转为手动编辑
            </Button>
          </div>
          <details className="mt-2 text-[10px] text-ink-2">
            <summary className="cursor-pointer select-none">查看逐指设计（英文）</summary>
            <ul className="mt-1.5 space-y-1 rounded-lg bg-bg/50 p-2 leading-4">
              {concept.fingers.map((finger) => (
                <li key={finger.finger}>
                  <span className="font-medium text-ink">{finger.finger}</span>：{finger.detail}
                </li>
              ))}
            </ul>
          </details>
        </div>
      ) : null}

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <Field label="项目名" htmlFor="nail-name">
          <Input
            id="nail-name"
            value={draft.name}
            disabled={running}
            placeholder="e.g. Spring French Press-On Nails"
            onChange={(event) => updateDraft({ name: event.target.value })}
          />
        </Field>
        <Field label="品牌名" htmlFor="nail-brand">
          <Input
            id="nail-brand"
            value={draft.brand}
            disabled={running}
            placeholder="Shown on cards and packaging, optional"
            onChange={(event) => updateDraft({ brand: event.target.value })}
          />
        </Field>
        <Field label="SKU / 款号" htmlFor="nail-sku">
          <Input
            id="nail-sku"
            value={draft.sku}
            disabled={running}
            placeholder="e.g. PA-2401"
            onChange={(event) => updateDraft({ sku: event.target.value })}
          />
        </Field>
        <Field label="目标平台" htmlFor="nail-platform">
          <Select
            id="nail-platform"
            value={draft.platform}
            disabled={running}
            onChange={(event) => updateDraft({ platform: event.target.value as typeof draft.platform })}
          >
            {NAIL_PLATFORMS.map((platform) => (
              <option key={platform.id} value={platform.id}>
                {platform.label}
              </option>
            ))}
          </Select>
        </Field>
      </div>

      <div className="mt-4 border-t border-line pt-4">
        <h3 className="text-xs font-semibold text-ink">甲片规格</h3>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="甲型" htmlFor="nail-shape">
            <Select
              id="nail-shape"
              value={draft.spec.shape}
              disabled={running || conceptLocked}
              onChange={(event) => updateSpec({ shape: event.target.value })}
            >
              {NAIL_SHAPES.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="长度" htmlFor="nail-length">
            <Select
              id="nail-length"
              value={draft.spec.length}
              disabled={running || conceptLocked}
              onChange={(event) => updateSpec({ length: event.target.value })}
            >
              {NAIL_LENGTHS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="尺码" htmlFor="nail-size-system">
            <Select
              id="nail-size-system"
              value={draft.spec.sizeSystem}
              disabled={running || conceptLocked}
              onChange={(event) => updateSpec({ sizeSystem: event.target.value })}
            >
              {NAIL_SIZE_SYSTEMS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="五指尺寸" htmlFor="nail-sizes" hint="可选，用逗号分隔，最多 5 个">
            <Input
              id="nail-sizes"
              value={draft.spec.sizes}
              disabled={running}
              placeholder="15, 12, 11, 9, 7"
              onChange={(event) => updateSpec({ sizes: event.target.value })}
            />
          </Field>
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <Field label="配色" htmlFor="nail-palette">
            <Input
              id="nail-palette"
              value={draft.spec.palette}
              disabled={running || conceptLocked}
              placeholder="e.g. Milky white, champagne gold, dusty rose"
              onChange={(event) => updateSpec({ palette: event.target.value })}
            />
          </Field>
          <Field label="风格" htmlFor="nail-style">
            <Input
              id="nail-style"
              value={draft.spec.style}
              disabled={running || conceptLocked}
              placeholder="e.g. French, cat-eye, retro, bridal"
              onChange={(event) => updateSpec({ style: event.target.value })}
            />
          </Field>
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <Field label="装饰" htmlFor="nail-decorations">
            <Input
              id="nail-decorations"
              value={draft.spec.decorations}
              disabled={running || conceptLocked}
              placeholder="e.g. pearls, gold lines, 3D florals, rhinestones"
              onChange={(event) => updateSpec({ decorations: event.target.value })}
            />
          </Field>
          <Field label="款式描述" htmlFor="nail-design-prompt">
            <Input
              id="nail-design-prompt"
              value={draft.designPrompt}
              disabled={running || conceptLocked}
              placeholder="Detailed English design brief, or click AI 读取款式 above"
              onChange={(event) => updateDraft({ designPrompt: event.target.value })}
            />
          </Field>
        </div>
        <div className="mt-3">
          <Field label="备注" htmlFor="nail-notes" hint="场景、拍摄要求或制作说明，可选">
            <Textarea
              id="nail-notes"
              value={draft.spec.notes}
              disabled={running || conceptLocked}
              placeholder="e.g. Hand-only wearing shot, no face; keep colors accurate."
              onChange={(event) => updateSpec({ notes: event.target.value })}
            />
          </Field>
        </div>
        {draft.mode === 'listing' ? (
          <label className="mt-3 flex cursor-pointer items-center gap-2 text-xs text-ink-2">
            <input
              type="checkbox"
              checked={draft.includeBrandCard}
              disabled={running}
              className="h-3.5 w-3.5"
              onChange={(event) => updateDraft({ includeBrandCard: event.target.checked })}
            />
            附加一张品牌包装卡（Canvas 合成，不计 AI 生图）
          </label>
        ) : null}
      </div>

      {draft.mode === 'listing' ? (
        <div className="mt-4 border-t border-line pt-4">
          <h3 className="text-xs font-semibold text-ink">上架文案</h3>
          <div className="mt-3 grid gap-3">
            <Field label="商品标题" htmlFor="nail-copy-title">
              <Input
                id="nail-copy-title"
                value={draft.copy.title}
                disabled={running}
                placeholder="English product title, written to listing.md"
                onChange={(event) => updateCopy({ title: event.target.value })}
              />
            </Field>
            <Field label="商品描述" htmlFor="nail-copy-description">
              <Textarea
                id="nail-copy-description"
                value={draft.copy.description}
                disabled={running}
                placeholder="English selling points, materials and wear occasions"
                onChange={(event) => updateCopy({ description: event.target.value })}
              />
            </Field>
            <Field label="标签" htmlFor="nail-copy-tags" hint="用逗号分隔，不要加 #">
              <Input
                key={`${draft.id}:${tagsText}`}
                id="nail-copy-tags"
                defaultValue={tagsText}
                disabled={running}
                placeholder="press on nails, french nails, wedding nails"
                onBlur={(event) => commitTags(event.target.value)}
              />
            </Field>
          </div>
        </div>
      ) : null}
    </section>
  )
}
