/** 导出弹窗：图纸、效果图、用色 CSV 和打包 ZIP。 */
import { FileImage, FileSpreadsheet, Image, Package } from 'lucide-react'
import { useState } from 'react'
import { Button, Modal } from '@/components/ui'
import { messageOf } from '@/lib/errors'
import {
  exportColorsCsv,
  exportPatternPng,
  exportPerlerZip,
  exportPreviewPng,
  type PatternExportOptions,
} from '@/lib/perler'
import { useAppStore } from '@/store/appStore'
import { usePerlerStore } from '../usePerlerStore'

type ExportKey = 'pattern' | 'preview' | 'csv' | 'zip'

export function ExportDialog() {
  const open = usePerlerStore((state) => state.exportOpen)
  const closeExport = usePerlerStore((state) => state.closeExport)
  const result = usePerlerStore((state) => state.result)
  const detail = usePerlerStore((state) => state.detail)
  const project = usePerlerStore((state) => state.project)
  const config = usePerlerStore((state) => state.config)
  const pushToast = useAppStore((state) => state.pushToast)
  const [options, setOptions] = useState<PatternExportOptions>({
    showCoords: true,
    showLegend: true,
    showCellCodes: false,
  })
  const [busy, setBusy] = useState<ExportKey | null>(null)

  if (!result) return null

  const name = project?.name ?? '拼豆作品'
  const setOption = (key: keyof PatternExportOptions, value: boolean) =>
    setOptions((current) => ({ ...current, [key]: value }))

  const run = async (key: ExportKey, action: () => Promise<void>, success: string) => {
    setBusy(key)
    try {
      await action()
      pushToast('success', success)
    } catch (error) {
      pushToast('error', messageOf(error))
    } finally {
      setBusy(null)
    }
  }

  return (
    <Modal
      open={open}
      title="导出拼豆图纸"
      description={`${result.grid} × ${result.grid} · ${result.total} 颗 · ${result.used.length} 色 · 成品约 ${result.sizeCm} cm`}
      onClose={closeExport}
      widthClassName="max-w-lg"
      footer={
        <Button variant="secondary" onClick={closeExport}>
          关闭
        </Button>
      }
    >
      <div className="space-y-4">
        {detail && result.grid < detail.recommendedGrid ? (
          <p className="rounded-xl border border-warn/35 bg-warn-soft px-3 py-2 text-[11px] leading-5 text-warn">
            当前 {result.grid}×{result.grid} 低于这张图的推荐尺寸 {detail.recommendedGrid}×{detail.recommendedGrid}，
            导出图纸会丢失五官和边缘。建议先回右侧改用推荐尺寸。
          </p>
        ) : null}

        <div className="space-y-2 rounded-xl border border-line bg-subtle/30 p-3">
          <p className="text-[11px] font-medium text-ink-2">图纸选项</p>
          {[
            ['showCoords', '行列坐标', '图纸四周每 5 格标数字'],
            ['showLegend', '图例与用量', '附色号、HEX 和颗数'],
            ['showCellCodes', '格内标色号', '黑白打印或色弱时更容易对照'],
          ].map(([key, label, hint]) => (
            <label key={key} className="flex cursor-pointer items-center justify-between gap-3 rounded-lg px-1 py-0.5">
              <span>
                <span className="block text-xs text-ink">{label}</span>
                <span className="block text-[10px] text-ink-3">{hint}</span>
              </span>
              <input
                type="checkbox"
                checked={options[key as keyof PatternExportOptions]}
                onChange={(event) => setOption(key as keyof PatternExportOptions, event.target.checked)}
                className="h-4 w-4 shrink-0 cursor-pointer"
              />
            </label>
          ))}
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-panel px-3 py-2.5">
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 text-xs font-medium text-ink">
                <FileImage className="h-3.5 w-3.5 text-accent" />
                图纸 PNG
              </p>
              <p className="mt-0.5 text-[10px] leading-4 text-ink-3">2x 分辨率，含坐标和图例，适合打印</p>
            </div>
            <Button
              size="sm"
              variant="primary"
              loading={busy === 'pattern'}
              onClick={() => void run('pattern', () => exportPatternPng(result, name, options), '图纸已导出')}
            >
              导出
            </Button>
          </div>

          <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-panel px-3 py-2.5">
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 text-xs font-medium text-ink">
                <Image className="h-3.5 w-3.5 text-accent" />
                效果图 PNG
              </p>
              <p className="mt-0.5 text-[10px] leading-4 text-ink-3">拼豆成品效果，适合预览和分享</p>
            </div>
            <Button
              size="sm"
              variant="secondary"
              loading={busy === 'preview'}
              onClick={() =>
                void run('preview', () => exportPreviewPng(result, name, config.showBeadHoles), '效果图已导出')
              }
            >
              导出
            </Button>
          </div>

          <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-panel px-3 py-2.5">
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 text-xs font-medium text-ink">
                <FileSpreadsheet className="h-3.5 w-3.5 text-accent" />
                用色清单 CSV
              </p>
              <p className="mt-0.5 text-[10px] leading-4 text-ink-3">色号、颜色、HEX、数量、占比</p>
            </div>
            <Button
              size="sm"
              variant="secondary"
              loading={busy === 'csv'}
              onClick={() => void run('csv', async () => exportColorsCsv(result, name), '用色清单已导出')}
            >
              导出
            </Button>
          </div>

          <div className="flex items-center justify-between gap-3 rounded-xl border border-accent/35 bg-accent-soft/40 px-3 py-2.5">
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 text-xs font-medium text-ink">
                <Package className="h-3.5 w-3.5 text-accent" />
                打包 ZIP
              </p>
              <p className="mt-0.5 text-[10px] leading-4 text-ink-3">图纸 + 效果图 + CSV + 参数 + 施工说明</p>
            </div>
            <Button
              size="sm"
              variant="primary"
              loading={busy === 'zip'}
              onClick={() => void run('zip', () => exportPerlerZip(result, config, name, options), '文件包已导出')}
            >
              打包
            </Button>
          </div>
        </div>

        <p className="text-[10px] leading-4 text-ink-3">
          所有导出都在本机生成，不会上传图片。图纸格子会自动限制在可打印尺寸内。
        </p>
      </div>
    </Modal>
  )
}
