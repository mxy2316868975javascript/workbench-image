/** 美甲导出包：把已完成的槽位图片、manifest、规格 JSON 和上架文案打成 ZIP。 */

import { listNailImages } from '@/lib/db/nailImages'
import { AppError, messageOf } from '@/lib/errors'
import {
  buildNailBatchManifest,
  buildNailListingMarkdown,
  buildNailManifest,
  buildNailSpecJson,
  type NailBatchDesignManifest,
  type NailExportImage,
  nailBatchDesignDir,
  nailBatchPackageFilename,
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

export interface NailBatchExportResult extends NailExportResult {
  designs: number
}

async function collectSelectedImages(
  draft: NailDraft,
  zipPrefix: string,
): Promise<{ entries: ZipEntry[]; images: NailExportImage[] }> {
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
    const relative = `${dir}/${file}`
    const path = zipPrefix ? `${zipPrefix}/${relative}` : relative
    entries.push({ path, data: new Uint8Array(await record.blob.arrayBuffer()) })
    images.push({
      index: images.length,
      slot: plan.slot,
      file: relative,
      width: record.width ?? plan.width,
      height: record.height ?? plan.height,
    })
  }
  return { entries, images }
}

export async function exportNailPackage(draft: NailDraft): Promise<NailExportResult> {
  const { entries, images } = await collectSelectedImages(draft, '')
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

/** 整批导出：每款一个独立子目录，根目录 batch.json 记录款式清单。 */
export async function exportNailBatchPackage(drafts: NailDraft[]): Promise<NailBatchExportResult> {
  const first = drafts[0]
  const batch = first?.batch
  if (!first || !batch) {
    throw new AppError({ kind: 'validation', message: '当前项目不属于任何批次' })
  }
  const ordered = [...drafts].sort((a, b) => (a.batch?.index ?? 0) - (b.batch?.index ?? 0))
  const entries: ZipEntry[] = []
  const designs: NailBatchDesignManifest[] = []
  let exported = 0
  const exportedAt = Date.now()

  for (let index = 0; index < ordered.length; index += 1) {
    const draft = ordered[index] as NailDraft
    const designName = draft.name || `Design ${index + 1}`
    const directory = nailBatchDesignDir(index, designName)
    let collected: { entries: ZipEntry[]; images: NailExportImage[] }
    try {
      collected = await collectSelectedImages(draft, directory)
    } catch (error) {
      throw new AppError({
        kind: 'validation',
        message: `第 ${index + 1} 款「${designName}」无法导出：${messageOf(error)}`,
      })
    }
    entries.push(...collected.entries)
    exported += collected.images.length
    const manifest = buildNailManifest({ draft, images: collected.images, exportedAt })
    const spec = buildNailSpecJson(draft, collected.images)
    entries.push({ path: `${directory}/manifest.json`, data: JSON.stringify(manifest, null, 2) })
    entries.push({ path: `${directory}/spec.json`, data: JSON.stringify(spec, null, 2) })
    if (draft.mode === 'listing') {
      entries.push({ path: `${directory}/listing.md`, data: buildNailListingMarkdown(draft) })
    }
    designs.push({
      index,
      name: designName,
      sku: draft.sku,
      directory,
      conceptCode: draft.concept?.code ?? null,
      conceptName: draft.concept?.name ?? null,
      images: collected.images,
    })
  }

  const batchManifest = buildNailBatchManifest({
    batch: { id: batch.id, name: batch.name, size: batch.size, createdAt: batch.createdAt },
    designs,
    exportedAt,
  })
  entries.push({ path: 'batch.json', data: JSON.stringify(batchManifest, null, 2) })

  return {
    blob: buildZip(entries),
    filename: nailBatchPackageFilename(batch.name || 'Nail Collection'),
    exported,
    designs: ordered.length,
  }
}
