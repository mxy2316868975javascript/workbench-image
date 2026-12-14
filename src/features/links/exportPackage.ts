/** 链接拆解导出包：单语言生成图 + Markdown/JSON 交付物，打成 ZIP。 */
import { listLinkImages } from '@/lib/db/linkImages'
import type { LinkImageRecord } from '@/lib/db/types'
import { AppError } from '@/lib/errors'
import { buildManifest, extensionFor, packageFilename, pickGenerated } from '@/lib/link/export-package'
import type { LinkImageLanguage } from '@/lib/link/generate'
import { buildDelivery, buildJson, buildMarkdown } from '@/lib/link/preview'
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

export async function exportLinkPackage(
  draft: LinkDraft,
  language: LinkImageLanguage = 'zh',
): Promise<ExportLinkResult> {
  const records: LinkImageRecord[] = await listLinkImages(draft.id)
  const english = language === 'en'
  const plans = english ? draft.enImagePlan : draft.imagePlan
  const indexes = plans.map((plan) => plan.index)
  const picked = pickGenerated(records, indexes, language)
  if (picked.picked.length === 0) {
    throw new AppError({
      kind: 'validation',
      message: english ? '还没有英文生成图，先生成再导出' : '还没有生成图，先批量生成再导出',
    })
  }

  const entries: ZipEntry[] = []
  const imageNames: string[] = []
  for (const { index, record } of picked.picked) {
    const name = `${english ? 'generated-en' : 'generated'}-${index + 1}.${extensionFor(record.mime)}`
    imageNames.push(name)
    entries.push({ path: name, data: new Uint8Array(await record.blob.arrayBuffer()) })
  }

  const exportedAt = Date.now()
  const generatedIndexes = new Set(picked.picked.map((item) => item.index))
  const delivery = buildDelivery(draft, language, { generatedIndexes })
  entries.push({
    path: english ? 'result-en.md' : 'result.md',
    data: buildMarkdown(draft, language, { generatedIndexes }),
  })
  entries.push({
    path: english ? 'result-en.json' : 'result.json',
    data: buildJson(draft, language, { generatedIndexes }),
  })
  entries.push({
    path: 'manifest.json',
    data: JSON.stringify(
      buildManifest({
        title: delivery.title,
        author: draft.source?.author ?? '',
        platform: draft.source?.platform ?? '',
        url: draft.source?.url ?? '',
        tags: delivery.tags,
        coverLines: delivery.coverLines,
        images: english ? [] : imageNames,
        missing: english ? [] : picked.missing,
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
    blob: buildZip(entries),
    exported: picked.picked.length,
    exportedZh: english ? 0 : picked.picked.length,
    exportedEn: english ? picked.picked.length : 0,
    missing: english ? [] : picked.missing,
    missingEn: english ? picked.missing : [],
    exportedAt,
  }
}

export async function downloadLinkPackage(
  draft: LinkDraft,
  language: LinkImageLanguage = 'zh',
): Promise<ExportLinkResult> {
  const result = await exportLinkPackage(draft, language)
  const title = buildDelivery(draft, language).title || draft.source?.title || ''
  downloadBlob(result.blob, packageFilename(title, new Date(), language))
  return result
}
