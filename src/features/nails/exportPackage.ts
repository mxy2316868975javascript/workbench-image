/** 美甲导出包：把已完成的槽位图片、manifest、规格 JSON 和上架文案打成 ZIP。 */

import { listNailImages } from '@/lib/db/nailImages'
import { AppError } from '@/lib/errors'
import {
  buildNailListingMarkdown,
  buildNailManifest,
  buildNailSpecJson,
  type NailExportImage,
  nailExtensionFor,
  nailImageFileName,
  nailPackageFilename,
} from '@/lib/nail/export-package'
import type { NailDraft } from '@/lib/nail/types'
import { buildZip, type ZipEntry } from '@/lib/zip'

export interface NailExportResult {
  blob: Blob
  filename: string
  exported: number
}

export async function exportNailPackage(draft: NailDraft): Promise<NailExportResult> {
  const selected = draft.plans.filter((plan) => plan.selected)
  if (selected.length === 0) {
    throw new AppError({ kind: 'validation', message: '请至少勾选一张要导出的图片' })
  }
  const incomplete = selected.filter((plan) => plan.status !== 'done')
  if (incomplete.length > 0) {
    throw new AppError({
      kind: 'validation',
      message: `还有 ${incomplete.length} 张已选图片未完成，先继续生成再导出`,
    })
  }

  const records = await listNailImages(draft.id)
  const bySlot = new Map(
    records
      .filter((record) => record.kind === 'generated' || record.kind === 'composite')
      .map((record) => [record.slot, record] as const),
  )
  const dir = draft.mode === 'listing' ? 'listing' : 'preview'
  const entries: ZipEntry[] = []
  const images: NailExportImage[] = []

  for (const plan of selected) {
    const record = bySlot.get(plan.slot)
    if (!record) {
      throw new AppError({ kind: 'validation', message: `缺少「${plan.title}」的图片，请重新生成` })
    }
    const file = nailImageFileName(images.length, plan.slot, nailExtensionFor(record.mime))
    const path = `${dir}/${file}`
    entries.push({ path, data: new Uint8Array(await record.blob.arrayBuffer()) })
    images.push({
      index: images.length,
      slot: plan.slot,
      file: path,
      width: record.width ?? plan.width,
      height: record.height ?? plan.height,
    })
  }

  const exportedAt = Date.now()
  const manifest = buildNailManifest({ draft, images, exportedAt })
  const spec = buildNailSpecJson(draft, images)
  entries.push({ path: 'manifest.json', data: JSON.stringify(manifest, null, 2) })
  entries.push({ path: 'spec.json', data: JSON.stringify(spec, null, 2) })
  if (draft.mode === 'listing') {
    entries.push({ path: 'listing.md', data: buildNailListingMarkdown(draft) })
  }

  return {
    blob: buildZip(entries),
    filename: nailPackageFilename(draft.name || draft.brand || draft.sku || 'press-on-nails'),
    exported: images.length,
  }
}
