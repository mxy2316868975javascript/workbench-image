/** 链接拆解导出包：生成图 + Markdown/JSON 交付物，打成 ZIP。 */
import { listLinkImages } from '@/lib/db/linkImages'
import type { LinkImageRecord } from '@/lib/db/types'
import { AppError } from '@/lib/errors'
import { buildManifest, extensionFor, packageFilename, pickGenerated } from '@/lib/link/export-package'
import { buildEnglishMarkdown, buildJson, buildMarkdown } from '@/lib/link/preview'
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

export async function exportLinkPackage(draft: LinkDraft): Promise<ExportLinkResult> {
  const records: LinkImageRecord[] = await listLinkImages(draft.id)
  const indexes = draft.imagePlan.map((plan) => plan.index)
  const zh = pickGenerated(records, indexes, 'zh')
  const en = pickGenerated(records, indexes, 'en')
  if (zh.picked.length === 0 && en.picked.length === 0) {
    throw new AppError({ kind: 'validation', message: '还没有生成图，先批量生成再导出' })
  }

  const entries: ZipEntry[] = []
  const imageNames: string[] = []
  for (const { index, record } of zh.picked) {
    const name = `generated-${index + 1}.${extensionFor(record.mime)}`
    imageNames.push(name)
    entries.push({ path: name, data: new Uint8Array(await record.blob.arrayBuffer()) })
  }
  const imageNamesEn: string[] = []
  for (const { index, record } of en.picked) {
    const name = `generated-en-${index + 1}.${extensionFor(record.mime)}`
    imageNamesEn.push(name)
    entries.push({ path: name, data: new Uint8Array(await record.blob.arrayBuffer()) })
  }

  const exportedAt = Date.now()
  entries.push({ path: 'result.md', data: buildMarkdown(draft) })
  const englishMarkdown = buildEnglishMarkdown(draft)
  if (englishMarkdown) entries.push({ path: 'result-en.md', data: englishMarkdown })
  entries.push({ path: 'result.json', data: buildJson(draft) })
  entries.push({
    path: 'manifest.json',
    data: JSON.stringify(
      buildManifest({
        title: draft.source?.title ?? '',
        author: draft.source?.author ?? '',
        platform: draft.source?.platform ?? '',
        url: draft.source?.url ?? '',
        images: imageNames,
        missing: zh.missing,
        imagesEn: imageNamesEn,
        missingEn: en.missing,
        languages: [...(zh.picked.length > 0 ? ['zh'] : []), ...(en.picked.length > 0 ? ['en'] : [])],
        exportedAt,
      }),
      null,
      2,
    ),
  })

  return {
    blob: buildZip(entries),
    exported: zh.picked.length + en.picked.length,
    exportedZh: zh.picked.length,
    exportedEn: en.picked.length,
    missing: zh.missing,
    missingEn: en.missing,
    exportedAt,
  }
}

export async function downloadLinkPackage(draft: LinkDraft): Promise<ExportLinkResult> {
  const result = await exportLinkPackage(draft)
  downloadBlob(result.blob, packageFilename(draft.source?.title ?? ''))
  return result
}
