/** 内容增长 ZIP 导出：图片 + 文案 + 排期 CSV + Markdown/JSON 汇总。 */
import { listGrowthImages } from '@/lib/db/growthImages'
import {
  buildGrowthJson,
  buildGrowthMarkdown,
  buildScheduleCsv,
  growthPostBasename,
  growthProjectTitle,
} from '@/lib/growth/export'
import type { GrowthDraft } from '@/lib/growth/types'
import { buildZip, downloadBlob, type ZipEntry } from '@/lib/zip'

function extensionForMime(mime: string): string {
  if (mime.includes('jpeg') || mime.includes('jpg')) return 'jpg'
  if (mime.includes('webp')) return 'webp'
  return 'png'
}

function slugify(title: string): string {
  const slug = title
    .trim()
    .replace(/[\\/:*?"<>|\s]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
  return slug.slice(0, 40) || 'content'
}

export interface GrowthExportResult {
  blob: Blob
  filename: string
  missing: number
}

/** 读取项目图片并组装 ZIP；缺失配图不阻断导出，只记在 manifest 和返回值里。 */
export async function exportGrowthPackage(draft: GrowthDraft): Promise<GrowthExportResult> {
  const images = await listGrowthImages(draft.id)
  const postRecords = new Map<string, (typeof images)[number]>()
  let logoRecord: (typeof images)[number] | null = null
  for (const record of images) {
    if (record.kind === 'logo') logoRecord = record
    else if (record.postId) postRecords.set(record.postId, record)
  }

  const imageNames: Record<string, string> = {}
  const entries: ZipEntry[] = []
  const missing: string[] = []

  draft.posts.forEach((post, index) => {
    const base = growthPostBasename(index)
    const record = post.imageId ? (postRecords.get(post.id) ?? null) : null
    if (post.imageId && record) {
      const ext = extensionForMime(record.mime)
      imageNames[post.id] = `images/${base}.${ext}`
    } else {
      missing.push(base)
    }
    const imageTextLines = [
      post.imageTitle,
      post.imageSubtitle,
      ...post.imagePoints.map((point, pointIndex) => `${pointIndex + 1}. ${point}`),
    ].filter(Boolean)
    const captionLines = [
      post.hook,
      '',
      post.caption,
      '',
      post.tags.map((tag) => `#${tag}`).join(' '),
      post.cta,
      '',
      '[图上文案]',
      ...imageTextLines,
    ]
    entries.push({ path: `captions/${base}.txt`, data: `${captionLines.join('\n').trim()}\n` })
  })

  for (const post of draft.posts) {
    const record = post.imageId ? postRecords.get(post.id) : null
    if (!post.imageId || !record) continue
    entries.push({
      path: imageNames[post.id] ?? `images/${post.id}.png`,
      data: new Uint8Array(await record.blob.arrayBuffer()),
    })
  }

  if (draft.logoImageId && logoRecord) {
    const ext = extensionForMime(logoRecord.mime)
    entries.push({
      path: `images/logo.${ext}`,
      data: new Uint8Array(await logoRecord.blob.arrayBuffer()),
    })
  }

  entries.push({ path: 'schedule.csv', data: buildScheduleCsv(draft, imageNames) })
  entries.push({ path: 'result.md', data: buildGrowthMarkdown(draft) })
  entries.push({ path: 'result.json', data: buildGrowthJson(draft) })
  entries.push({
    path: 'manifest.json',
    data: `${JSON.stringify(
      {
        title: growthProjectTitle(draft),
        language: draft.language,
        posts: draft.posts.length,
        missingImages: missing,
      },
      null,
      2,
    )}\n`,
  })

  const blob = buildZip(entries)
  return { blob, filename: `growth-${slugify(growthProjectTitle(draft))}.zip`, missing: missing.length }
}

export { downloadBlob }
