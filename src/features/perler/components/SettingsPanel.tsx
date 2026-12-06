/** 右侧参数栏：尺寸、色板、效果、统计和用色清单。 */
import { Copy, Palette } from 'lucide-react'
import { type ReactNode, useEffect, useState } from 'react'
import { Badge, Button, Field, Input, Select } from '@/components/ui'
import { cn } from '@/lib/cn'
import {
  buildColorCsv,
  getPerlerPalette,
  PERLER_GRID_PRESETS,
  PERLER_PALETTE_OPTIONS,
  type PerlerPaletteId,
} from '@/lib/perler'
import { useAppStore } from '@/store/appStore'
import { usePerlerStore } from '../usePerlerStore'

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="space-y-2.5">
      <div>
        <h2 className="text-xs font-semibold text-ink">{title}</h2>
        {hint ? <p className="mt-0.5 text-[11px] leading-4 text-ink-3">{hint}</p> : null}
      </div>
      {children}
    </section>
  )
}

function ToggleRow({
  id,
  label,
  hint,
  checked,
  onChange,
}: {
  id: string
  label: string
  hint?: string
  checked: boolean
  onChange: (checked: boolean) => void
}) {
  return (
    <label htmlFor={id} className="flex cursor-pointer items-center justify-between gap-3 rounded-lg px-1 py-1">
      <span className="min-w-0">
        <span className="block text-xs text-ink">{label}</span>
        {hint ? <span className="mt-0.5 block text-[11px] leading-4 text-ink-3">{hint}</span> : null}
      </span>
      <input
        id={id}
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="h-4 w-4 shrink-0 cursor-pointer"
      />
    </label>
  )
}

export function SettingsPanel() {
  const config = usePerlerStore((state) => state.config)
  const result = usePerlerStore((state) => state.result)
  const updateConfig = usePerlerStore((state) => state.updateConfig)
  const pushToast = useAppStore((state) => state.pushToast)
  const [gridDraft, setGridDraft] = useState(String(config.grid))
  const [copying, setCopying] = useState(false)

  useEffect(() => {
    setGridDraft(String(config.grid))
  }, [config.grid])

  const commitGrid = () => {
    const next = Number(gridDraft)
    if (Number.isFinite(next)) updateConfig({ grid: next })
    else setGridDraft(String(config.grid))
  }

  const palette = getPerlerPalette(config.paletteId)

  const copyColors = async () => {
    if (!result) return
    setCopying(true)
    try {
      await navigator.clipboard.writeText(buildColorCsv(result))
      pushToast('success', '用色清单已复制，可直接粘贴到表格')
    } catch {
      pushToast('error', '复制失败，请检查浏览器剪贴板权限')
    } finally {
      setCopying(false)
    }
  }

  return (
    <div className="space-y-5 px-4 py-4">
      <Section title="尺寸与色板" hint="网格越大细节越多，豆子和工作量也越多。">
        <div className="space-y-1.5">
          <span className="text-[11px] font-medium text-ink-2">网格尺寸</span>
          <div className="flex flex-wrap gap-1.5">
            {PERLER_GRID_PRESETS.map((value) => (
              <button
                key={value}
                type="button"
                onClick={() => updateConfig({ grid: value })}
                className={cn(
                  'h-7 cursor-pointer rounded-md border px-2 text-[11px] font-medium transition-colors',
                  config.grid === value
                    ? 'border-accent/50 bg-accent-soft text-accent'
                    : 'border-line bg-subtle/50 text-ink-2 hover:border-ink-3/40 hover:bg-hover hover:text-ink',
                )}
              >
                {value}×{value}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <Input
              type="number"
              min={24}
              max={128}
              value={gridDraft}
              aria-label="自定义网格尺寸"
              onChange={(event) => setGridDraft(event.target.value)}
              onBlur={commitGrid}
              onKeyDown={(event) => {
                if (event.key === 'Enter') commitGrid()
              }}
              className="h-8 w-24"
            />
            <span className="text-[11px] text-ink-3">自定义 24–128 格</span>
          </div>
        </div>

        <Field label="拼豆色板" hint={palette.description}>
          <Select
            value={config.paletteId}
            onChange={(event) => updateConfig({ paletteId: event.target.value as PerlerPaletteId })}
          >
            {PERLER_PALETTE_OPTIONS.map((option) => (
              <option key={option.id} value={option.id}>
                {option.label}（{option.count} 色）
              </option>
            ))}
          </Select>
        </Field>

        <Field label="豆子直径" hint="只影响成品尺寸估算，不改变图纸。">
          <Select
            value={String(config.beadSizeMm)}
            onChange={(event) => updateConfig({ beadSizeMm: event.target.value === '2.6' ? 2.6 : 5 })}
          >
            <option value="5">5mm 标准豆</option>
            <option value="2.6">2.6mm 迷你豆</option>
          </Select>
        </Field>
      </Section>

      <Section title="画面效果">
        <ToggleRow
          id="perler-enhance"
          label="色彩增强"
          hint="轻微提饱和和对比，抵消网格化后的发灰。"
          checked={config.enhance}
          onChange={(checked) => updateConfig({ enhance: checked })}
        />
        <ToggleRow
          id="perler-dither"
          label="平滑抖动"
          hint="过渡更顺，但会制造杂点；拼豆一般关闭。"
          checked={config.dither}
          onChange={(checked) => updateConfig({ dither: checked })}
        />
        <ToggleRow
          id="perler-holes"
          label="预览豆孔"
          hint="只影响预览和效果图，不影响图纸。"
          checked={config.showBeadHoles}
          onChange={(checked) => updateConfig({ showBeadHoles: checked })}
        />
        <div className="space-y-1.5 pt-1">
          <label htmlFor="perler-rare" className="text-[11px] font-medium text-ink-2">
            杂色合并阈值
          </label>
          <div className="flex items-center gap-2">
            <Input
              id="perler-rare"
              type="number"
              min={0}
              max={40}
              value={config.rareMergeMin}
              onChange={(event) => {
                if (event.target.value === '') return
                updateConfig({ rareMergeMin: Number(event.target.value) })
              }}
              className="h-8 w-20"
            />
            <span className="text-[11px] leading-4 text-ink-3">少于 N 颗的颜色并入最近色，0 表示不合并。</span>
          </div>
        </div>
      </Section>

      <Section title="用量统计">
        {result ? (
          <>
            <div className="grid grid-cols-2 gap-2">
              {[
                ['总颗数', `${result.total} 颗`],
                ['用色', `${result.used.length} 色`],
                ['成品尺寸', `${result.sizeCm} cm`],
                ['底板估算', `${result.boardCount} 块`],
              ].map(([label, value]) => (
                <div key={label} className="rounded-lg border border-line bg-subtle/40 px-2.5 py-2">
                  <p className="text-[10px] text-ink-3">{label}</p>
                  <p className="mt-0.5 text-sm font-semibold text-ink">{value}</p>
                </div>
              ))}
            </div>
            <p className="text-[11px] leading-4 text-ink-3">
              底板按常见的 29×29 拼板估算；成品尺寸按 {config.beadSizeMm}mm 豆计算。
            </p>
          </>
        ) : (
          <p className="rounded-lg border border-dashed border-line px-3 py-4 text-[11px] leading-5 text-ink-3">
            上传图片后，这里会显示总颗数、用色数、成品尺寸和底板数量。
          </p>
        )}
      </Section>

      <Section title="用色清单" hint={result ? '按用量从多到少排列，导出 CSV 可直接采购。' : undefined}>
        {result ? (
          <>
            <div className="flex items-center justify-between gap-2">
              <Badge tone="accent">
                <Palette className="mr-1 h-3 w-3" />
                {result.used.length} 色
              </Badge>
              <Button
                size="sm"
                variant="secondary"
                loading={copying}
                leftIcon={<Copy className="h-3.5 w-3.5" />}
                onClick={() => void copyColors()}
              >
                复制清单
              </Button>
            </div>
            <div className="max-h-72 space-y-1 overflow-y-auto pr-1">
              {result.used.map((color) => (
                <div
                  key={color.code}
                  className="flex items-center gap-2 rounded-lg border border-line/70 bg-subtle/30 px-2 py-1.5"
                >
                  <span
                    className="h-5 w-5 shrink-0 rounded border border-ink-3/40"
                    style={{ backgroundColor: color.hex }}
                    aria-hidden="true"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[11px] font-medium text-ink">
                      {color.code} {color.name}
                    </span>
                    <span className="block font-mono text-[10px] text-ink-3">{color.hex}</span>
                  </span>
                  <span className="shrink-0 text-[11px] tabular-nums text-ink-2">{color.count} 颗</span>
                </div>
              ))}
            </div>
          </>
        ) : (
          <p className="text-[11px] leading-4 text-ink-3">还没有结果。</p>
        )}
      </Section>

      <p className="border-t border-line pt-3 text-[10px] leading-4 text-ink-3">
        色板是常见拼豆色的近似值，不是品牌官方色号；采购时请以商家色卡为准。
      </p>
    </div>
  )
}
