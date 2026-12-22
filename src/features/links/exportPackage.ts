/** 链接拆解导出包：发布文案 + 生成图 + Markdown/JSON/manifest，打成 ZIP。 */
import { listLinkImages } from '@/lib/db/linkImages'
import type { LinkImageRecord } from '@/lib/db/types'
import { AppError } from '@/lib/errors'
import { buildManifest, extensionFor, packageFilename, pickGenerated } from '@/lib/link/export-package'
import { outroEnabled, outroImageUrl } from '@/lib/link/outro'
import { isDeliverySelected, sortPlansByOutputOrder } from '@/lib/link/plan-layout'
import {
  buildDelivery,
  buildJsonFromDelivery,
  buildMarkdownFromDelivery,
  buildPublishMarkdownFromDelivery,
} from '@/lib/link/preview'
import { XHS_PUBLISH_SPEC, xhsImageFileName } from '@/lib/link/publish-spec'
import type { LinkDraft } from '@/lib/link/types'
import { buildZip, downloadBlob, type ZipEntry } from '@/lib/zip'

export interface ExportLinkResult {
  blob: Blob
  exported: number
  missing: number[]
  exportedAt: number
}

async function createPackage(draft: LinkDraft): Promise<{ result: ExportLinkResult; title: string }> {
  const records: LinkImageRecord[] = await listLinkImages(draft.id)
  const plans = sortPlansByOutputOrder(draft.imagePlan).filter(isDeliverySelected)
  const incomplete = plans.filter((plan) => plan.status !== 'done' && plan.status !== 'sample')
  if (incomplete.length > 0) {
    throw new AppError({
      kind: 'validation',
      message: `还有 ${incomplete.length} 张已选图片未完成，先继续生成再导出`,
    })
  }
  const indexes = plans.map((plan) => plan.index)
  const deliveryOrder = new Map(plans.map((plan, position) => [plan.index, position]))
  const completedIndexes = new Set(
    plans.filter((plan) => plan.status === 'done' || plan.status === 'sample').map((plan) => plan.index),
  )
  const usableRecords = records.filter((record) => completedIndexes.has(record.index))
  const picked = pickGenerated(usableRecords, indexes)
  if (picked.picked.length === 0) {
    throw new AppError({
      kind: 'validation',
      message: '还没有生成图，先批量生成再导出',
    })
  }
  const planByIndex = new Map(plans.map((plan) => [plan.index, plan]))
  const imageFiles = picked.picked.map(({ index, record }) => {
    const plan = planByIndex.get(index)
    const role = plan?.role ?? (index === 0 ? 'cover' : 'page')
    const order = deliveryOrder.get(index) ?? 0
    return {
      index: order,
      planIndex: index,
      role,
      file: xhsImageFileName(order, role, extensionFor(record.mime)),
      record,
    }
  })
  if (imageFiles.length > XHS_PUBLISH_SPEC.imageMax) {
    throw new AppError({
      kind: 'validation',
      message: `小红书单篇最多 ${XHS_PUBLISH_SPEC.imageMax} 张图片，当前有 ${imageFiles.length} 张，请拆分成多篇`,
    })
  }
  let tailFile: string | null = null
  let tailBlob: Blob | null = null
  if (outroEnabled(draft)) {
    const total = imageFiles.length + 1
    if (total > XHS_PUBLISH_SPEC.imageMax) {
      throw new AppError({
        kind: 'validation',
        message: `小红书单篇最多 ${XHS_PUBLISH_SPEC.imageMax} 张图片，附加收尾图后当前有 ${total} 张，请取消 1 张内容卡片`,
      })
    }
    tailFile = xhsImageFileName(imageFiles.length, 'outro', 'png')
    const response = await fetch(outroImageUrl(import.meta.env.BASE_URL))
    if (!response.ok) {
      throw new AppError({ kind: 'network', message: '固定收尾图读取失败，请刷新后重试' })
    }
    tailBlob = await response.blob()
  }

  const entries: ZipEntry[] = []
  for (const item of imageFiles) {
    entries.push({
      path: `images/${item.file}`,
      data: new Uint8Array(await item.record.blob.arrayBuffer()),
    })
  }
  if (tailFile && tailBlob) {
    entries.push({
      path: `images/${tailFile}`,
      data: new Uint8Array(await tailBlob.arrayBuffer()),
    })
  }

  const exportedAt = Date.now()
  // buildDelivery 使用原始 plan.index 查图，生成文件名使用交付连续序号（01-cover、02-page-01...）。
  const deliveryIndexes = new Set(imageFiles.map((item) => item.planIndex))
  const generatedFiles = Object.fromEntries(imageFiles.map((item) => [item.planIndex, item.file]))
  const delivery = buildDelivery(draft, {
    generatedIndexes: deliveryIndexes,
    generatedFiles,
    ...(tailFile ? { outroFile: tailFile } : {}),
  })
  if (delivery.publish.errors.length > 0) {
    throw new AppError({ kind: 'validation', message: delivery.publish.errors.join('；') })
  }

  entries.push({ path: 'publish/title.txt', data: delivery.publish.title })
  entries.push({ path: 'publish/body.md', data: delivery.publish.bodyWithTags })
  entries.push({ path: 'publish/tags.txt', data: delivery.publish.tagsLine })
  entries.push({
    path: 'publish/publish.md',
    data: buildPublishMarkdownFromDelivery(delivery),
  })
  entries.push({
    path: 'result.md',
    data: buildMarkdownFromDelivery(delivery),
  })
  entries.push({
    path: 'result.json',
    data: buildJsonFromDelivery(delivery),
  })

  const imageNames = [...imageFiles.map((item) => item.file), ...(tailFile ? [tailFile] : [])]
  const manifestImageFiles = [
    ...imageFiles.map(({ index, planIndex, role, file }) => {
      const deliveryImage = delivery.images.find((image) => image.index === planIndex)
      return {
        index,
        role,
        file,
        ...(deliveryImage?.layout ? { layout: deliveryImage.layout } : {}),
        ...(deliveryImage?.panels ? { panelCount: deliveryImage.panels.length, panels: deliveryImage.panels } : {}),
        ...(deliveryImage?.sourceIndexes ? { sourceIndexes: deliveryImage.sourceIndexes } : {}),
      }
    }),
    ...(tailFile ? [{ index: imageFiles.length, role: 'outro' as const, file: tailFile, fixed: true }] : []),
  ]
  entries.push({
    path: 'manifest.json',
    data: JSON.stringify(
      buildManifest({
        title: delivery.publish.title || delivery.title,
        author: draft.source?.author ?? '',
        platform: draft.source?.platform ?? '',
        url: draft.source?.url ?? '',
        tags: delivery.tags,
        coverLines: delivery.coverLines,
        images: imageNames,
        missing: picked.missing.map((index) => deliveryOrder.get(index) ?? index),
        imageFiles: manifestImageFiles,
        publish: {
          title: delivery.publish.title,
          bodyWithTags: delivery.publish.bodyWithTags,
          counts: delivery.publish.counts,
          warnings: delivery.publish.warnings,
          errors: delivery.publish.errors,
        },
        exportedAt,
      }),
      null,
      2,
    ),
  })

  return {
    title: delivery.title || draft.source?.title || '',
    result: {
      blob: buildZip(entries),
      exported: imageFiles.length + (tailFile ? 1 : 0),
      missing: picked.missing.map((index) => deliveryOrder.get(index) ?? index),
      exportedAt,
    },
  }
}

export async function exportLinkPackage(draft: LinkDraft): Promise<ExportLinkResult> {
  return (await createPackage(draft)).result
}

export async function downloadLinkPackage(draft: LinkDraft): Promise<ExportLinkResult> {
  const { result, title } = await createPackage(draft)
  downloadBlob(result.blob, packageFilename(title, new Date()))
  return result
}
