/** 链接拆解导出包：发布文案 + 生成图 + Markdown/JSON/manifest，打成 ZIP。 */
import { listLinkImages } from '@/lib/db/linkImages'
import type { LinkImageRecord } from '@/lib/db/types'
import { AppError } from '@/lib/errors'
import { buildManifest, extensionFor, packageFilename, pickGenerated } from '@/lib/link/export-package'
import type { LinkImageLanguage } from '@/lib/link/generate'
import { sortPlansByOutputOrder } from '@/lib/link/plan-layout'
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
  exportedZh: number
  exportedEn: number
  missing: number[]
  missingEn: number[]
  exportedAt: number
}

async function createPackage(
  draft: LinkDraft,
  language: LinkImageLanguage,
): Promise<{ result: ExportLinkResult; title: string }> {
  const records: LinkImageRecord[] = await listLinkImages(draft.id)
  const english = language === 'en'
  const plans = sortPlansByOutputOrder(english ? draft.enImagePlan : draft.imagePlan)
  const indexes = plans.map((plan) => plan.index)
  const completedIndexes = new Set(
    plans.filter((plan) => plan.status === 'done' || plan.status === 'sample').map((plan) => plan.index),
  )
  const usableRecords = records.filter((record) => completedIndexes.has(record.index))
  const picked = pickGenerated(usableRecords, indexes, language)
  if (picked.picked.length === 0) {
    throw new AppError({
      kind: 'validation',
      message: english ? '还没有英文生成图，先生成再导出' : '还没有生成图，先批量生成再导出',
    })
  }
  const planByIndex = new Map(plans.map((plan) => [plan.index, plan]))
  const imageFiles = picked.picked.map(({ index, record }) => {
    const plan = planByIndex.get(index)
    const role = plan?.role ?? (index === 0 ? 'cover' : 'page')
    return {
      index,
      role,
      file: xhsImageFileName(index, role, extensionFor(record.mime)),
      record,
    }
  })
  if (imageFiles.length > XHS_PUBLISH_SPEC.imageMax) {
    throw new AppError({
      kind: 'validation',
      message: `小红书单篇最多 ${XHS_PUBLISH_SPEC.imageMax} 张图片，当前有 ${imageFiles.length} 张，请拆分成多篇`,
    })
  }

  const entries: ZipEntry[] = []
  for (const item of imageFiles) {
    entries.push({
      path: `images/${item.file}`,
      data: new Uint8Array(await item.record.blob.arrayBuffer()),
    })
  }

  const exportedAt = Date.now()
  const generatedIndexes = new Set(imageFiles.map((item) => item.index))
  const generatedFiles = Object.fromEntries(imageFiles.map((item) => [item.index, item.file]))
  const delivery = buildDelivery(draft, language, { generatedIndexes, generatedFiles })
  if (delivery.publish.errors.length > 0) {
    throw new AppError({ kind: 'validation', message: delivery.publish.errors.join('；') })
  }

  entries.push({ path: 'publish/title.txt', data: delivery.publish.title })
  entries.push({ path: 'publish/body.txt', data: delivery.publish.bodyWithTags })
  entries.push({ path: 'publish/tags.txt', data: delivery.publish.tagsLine })
  entries.push({
    path: 'publish/publish.md',
    data: buildPublishMarkdownFromDelivery(delivery, language),
  })
  entries.push({
    path: english ? 'result-en.md' : 'result.md',
    data: buildMarkdownFromDelivery(delivery, language),
  })
  entries.push({
    path: english ? 'result-en.json' : 'result.json',
    data: buildJsonFromDelivery(delivery),
  })

  const imageNames = imageFiles.map((item) => item.file)
  entries.push({
    path: 'manifest.json',
    data: JSON.stringify(
      buildManifest({
        title: delivery.publish.title || delivery.title,
        author: draft.source?.author ?? '',
        platform: draft.source?.platform ?? '',
        language,
        url: draft.source?.url ?? '',
        tags: delivery.tags,
        coverLines: delivery.coverLines,
        images: english ? [] : imageNames,
        missing: english ? [] : picked.missing,
        imageFiles: imageFiles.map(({ index, role, file }) => ({ index, role, file })),
        publish: {
          title: delivery.publish.title,
          bodyWithTags: delivery.publish.bodyWithTags,
          counts: delivery.publish.counts,
          warnings: delivery.publish.warnings,
          errors: delivery.publish.errors,
        },
        imagesEn: english ? imageNames : undefined,
        missingEn: english ? picked.missing : undefined,
        languages: [language],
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
      exported: imageFiles.length,
      exportedZh: english ? 0 : imageFiles.length,
      exportedEn: english ? imageFiles.length : 0,
      missing: english ? [] : picked.missing,
      missingEn: english ? picked.missing : [],
      exportedAt,
    },
  }
}

export async function exportLinkPackage(
  draft: LinkDraft,
  language: LinkImageLanguage = 'zh',
): Promise<ExportLinkResult> {
  return (await createPackage(draft, language)).result
}

export async function downloadLinkPackage(
  draft: LinkDraft,
  language: LinkImageLanguage = 'zh',
): Promise<ExportLinkResult> {
  const { result, title } = await createPackage(draft, language)
  downloadBlob(result.blob, packageFilename(title, new Date(), language))
  return result
}
