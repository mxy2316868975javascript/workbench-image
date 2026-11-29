/** 第 4 步：把部件图与拆解信息排版成一张可下载的工程图 */
import { useState } from 'react'
import { ArrowLeft, ArrowRight, Download, FileArchive, Loader2, Maximize2, Wand2 } from 'lucide-react'
import { garmentStore, useGarmentStore, useGarmentStoreSelector } from '../../store/garmentStore'
import { store } from '../../store/store'
import { AsyncImage } from '../viewer'
import { Badge, Button, Modal } from '../ui'
import { garmentSheetFilename } from '../../lib/garment/sheet-render'
import { downloadBlobAs, toPngBlob } from '../../lib/image-utils'
import { createZip, type ZipEntry } from '../../lib/zip'
import { countGarmentParts } from '../../lib/garment/spec'

export function SheetStep() {
  const project = useGarmentStoreSelector((state) =>
    state.activeProjectId ? state.projects[state.activeProjectId] : undefined,
  )
  const { composing, sheetOptions, error } = useGarmentStore()
  const [previewOpen, setPreviewOpen] = useState(false)

  if (!project?.spec) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 text-ink-3">
        <p className="text-sm">还没有拆解结果</p>
        <Button variant="primary" onClick={() => garmentStore.setStep(1)}>
          先完成拆解
        </Button>
      </div>
    )
  }

  const stats = countGarmentParts(project.parts)
  const sheet = project.sheet

  const downloadPng = () => {
    if (!sheet) return
    downloadBlobAs(sheet.blob, garmentSheetFilename(project.spec))
  }

  const downloadZip = async () => {
    if (!sheet) return
    const entries: ZipEntry[] = [
      { name: '拆解图.png', data: new Uint8Array(await sheet.blob.arrayBuffer()) },
      {
        name: 'spec.json',
        data: new TextEncoder().encode(
          JSON.stringify(
            {
              title: project.title,
              spec: project.spec,
              parts: project.parts.map((part) => ({
                name: part.name,
                evidence: part.evidence,
                role: part.role,
                prompt: part.prompt,
              })),
              variants: project.variants.map((variant) => ({ name: variant.name, changes: variant.changes })),
            },
            null,
            2,
          ),
        ),
      },
    ]
    for (const [index, part] of project.parts.entries()) {
      const imageId = part.imageIds[0]
      if (!imageId) continue
      const image = await store.getFullImage(imageId)
      if (!image?.blob) continue
      const png = await toPngBlob(image.blob)
      const safeName = part.name.replace(/[\\/:*?"<>|]/g, '')
      entries.push({
        name: `部件/${String(index + 1).padStart(2, '0')}-${safeName}.png`,
        data: new Uint8Array(await png.arrayBuffer()),
      })
    }
    downloadBlobAs(createZip(entries), `拆解包-${project.title.replace(/[\\/:*?"<>|]/g, '')}.zip`)
  }

  const toggle = (key: keyof typeof sheetOptions, value: boolean) =>
    garmentStore.setSheetOptions({ [key]: value })

  return (
    <div className="mx-auto flex w-full max-w-[1400px] flex-col gap-3 p-4">
      <section className="rounded-xl border border-line bg-panel p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold text-ink">拆解图</span>
              <Badge tone="muted">
                部件图 {stats.done}/{stats.total}
              </Badge>
              {stats.done < stats.total && <Badge tone="warn">部分部件未生成</Badge>}
            </div>
            <p className="mt-1 text-[11px] leading-relaxed text-ink-3">
              A4 比例 1600×2263。图上标注「可见 / 推定 / 假设」，页脚注明“不是生产纸样”。
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="w-28">
              <select
                value={sheetOptions.theme}
                onChange={(event) => garmentStore.setSheetOptions({ theme: event.target.value as 'light' | 'dark' })}
                className="h-8 w-full rounded-lg border border-line bg-bg px-2 text-[12px] text-ink"
              >
                <option value="light">浅色模板</option>
                <option value="dark">深色模板</option>
              </select>
            </div>
            <Button variant="primary" size="sm" disabled={composing} onClick={() => void garmentStore.composeSheet()}>
              {composing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Wand2 className="h-3.5 w-3.5" />}
              {composing ? '排版中…' : sheet ? '重新生成拆解图' : '生成拆解图'}
            </Button>
            <Button variant="ghost" size="sm" disabled={!sheet} onClick={downloadPng}>
              <Download className="h-3.5 w-3.5" /> PNG
            </Button>
            <Button variant="ghost" size="sm" disabled={!sheet} onClick={() => void downloadZip()}>
              <FileArchive className="h-3.5 w-3.5" /> ZIP
            </Button>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-line pt-3 text-[11px] text-ink-2">
          {(
            [
              ['showEvidence', '证据标注'],
              ['showColors', '色卡'],
              ['showBom', '面料/工艺/辅料'],
              ['showUnknowns', '待确认项'],
            ] as const
          ).map(([key, label]) => (
            <label key={key} className="flex items-center gap-1.5">
              <input type="checkbox" checked={sheetOptions[key]} onChange={(event) => toggle(key, event.target.checked)} />
              {label}
            </label>
          ))}
        </div>
      </section>

      {error && (
        <div className="rounded-lg bg-danger-soft px-3 py-2 text-[12px] leading-relaxed text-danger">{error}</div>
      )}

      {sheet ? (
        <section className="rounded-xl border border-line bg-panel p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-ink-3">
              已生成 · {new Date(sheet.createdAt).toLocaleString()} · {sheet.width}×{sheet.height}
            </span>
            <Button variant="ghost" size="xs" onClick={() => setPreviewOpen(true)}>
              <Maximize2 className="h-3.5 w-3.5" /> 查看大图
            </Button>
          </div>
          <button
            type="button"
            onClick={() => setPreviewOpen(true)}
            className="mt-2 w-full cursor-zoom-in overflow-hidden rounded-lg border border-line bg-subtle"
          >
            <AsyncImage blob={sheet.blob} alt="拆解图" className="max-h-[70vh] w-full object-contain" />
          </button>
        </section>
      ) : (
        <div className="flex h-60 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-line bg-panel/40 text-ink-3">
          <Wand2 className="h-6 w-6 opacity-40" />
          <p className="text-[12px]">还没有拆解图，点击「生成拆解图」</p>
        </div>
      )}

      {project.spec.unknowns.length > 0 && (
        <section className="rounded-xl border border-line bg-panel p-3">
          <h3 className="text-xs font-semibold text-ink">待确认项</h3>
          <p className="mt-1.5 text-[11px] leading-relaxed text-ink-2">{project.spec.unknowns.join('；')}</p>
        </section>
      )}

      <div className="flex items-center justify-between gap-2 pb-6">
        <Button variant="ghost" onClick={() => garmentStore.setStep(3)}>
          <ArrowLeft className="h-4 w-4" /> 回到部件图
        </Button>
        <Button variant="primary" onClick={() => garmentStore.setStep(5)}>
          下一步：仿制改款 <ArrowRight className="h-4 w-4" />
        </Button>
      </div>

      <Modal open={previewOpen} onClose={() => setPreviewOpen(false)} title="拆解图预览" width="max-w-5xl">
        {sheet && <AsyncImage blob={sheet.blob} alt="拆解图" className="max-h-[80vh] w-full object-contain" />}
      </Modal>
    </div>
  )
}
