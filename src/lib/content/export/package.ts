/**
 * 导出包：成页 PNG、标题、正文、标签、manifest 和 QA 记录打成一个 ZIP。
 * 高严重级别 QA 失败或授权未知时拒绝打包。
 */

import { AppError } from '../../errors.ts'
import { buildZip, type ZipEntry } from '../../zip.ts'
import { MAX_TAGS } from '../constants.ts'
import { exportBlockers } from '../qa/checks.ts'
import type { ContentPost, ExportManifest, ExportPackage, QARecord, Template } from '../types.ts'
import { buildExportManifest, type ExportPageImage, exportPagePath } from './manifest.ts'

export interface BuildExportPackageInput {
  post: ContentPost
  template: Template
  qa: QARecord
  images: ExportPageImage[]
  assets?: ExportManifest['assets']
  exportedAt?: number
  id?: string
}

export interface ExportPackageResult {
  pkg: ExportPackage
  blob: Blob
}

/** 包内固定文件顺序，UI 文件清单和实际打包共用。 */
export function exportPackagePaths(pageCount: number): string[] {
  const paths: string[] = []
  for (let index = 0; index < pageCount; index += 1) paths.push(exportPagePath(index))
  paths.push('title.txt', 'caption.txt', 'tags.txt', 'manifest.json', 'qa.json')
  return paths
}

export function normalizeExportTags(raw: string[]): string[] {
  const seen = new Set<string>()
  const tags: string[] = []
  for (const item of raw) {
    const tag = item.trim().replace(/^#+/, '').replace(/\s+/g, '')
    if (!tag || seen.has(tag)) continue
    seen.add(tag)
    tags.push(tag)
    if (tags.length >= MAX_TAGS) break
  }
  return tags
}

export function exportPackageFilename(date = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, '0')
  return `content-${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(
    date.getMinutes(),
  )}.zip`
}

function orderedPageImages(post: ContentPost, images: ExportPageImage[]): ExportPageImage[] {
  const byPage = new Map(images.map((image) => [image.pageId, image]))
  return [...post.pages]
    .sort((a, b) => a.order - b.order)
    .map((page) => byPage.get(page.id))
    .filter((image): image is ExportPageImage => Boolean(image))
}

export function buildExportPackageZip(input: BuildExportPackageInput): ExportPackageResult {
  const { post, template, qa } = input
  const exportedAt = input.exportedAt ?? Date.now()
  const title = post.title.trim()
  if (!title) {
    throw new AppError({ kind: 'validation', message: '标题为空，不能导出' })
  }

  const blockers = exportBlockers(qa)
  if (blockers.length > 0) {
    const labels = blockers.map((check) => check.label).join('、')
    throw new AppError({
      kind: 'validation',
      message: `QA 未通过：${labels}`,
      detail: '请先在 QA 清单里修复高严重级别问题。',
    })
  }

  const manifest = buildExportManifest({
    post,
    template,
    qa,
    images: input.images,
    assets: input.assets,
    exportedAt,
  })
  const images = orderedPageImages(post, input.images)
  const entries: ZipEntry[] = images.map((image, index) => ({ path: exportPagePath(index), data: image.data }))
  const tags = normalizeExportTags(post.tags)
  entries.push(
    { path: 'title.txt', data: title },
    { path: 'caption.txt', data: post.caption.trim() },
    { path: 'tags.txt', data: tags.map((tag) => `#${tag}`).join('\n') },
    { path: 'manifest.json', data: JSON.stringify(manifest, null, 2) },
    { path: 'qa.json', data: JSON.stringify(qa, null, 2) },
  )

  const pkg: ExportPackage = {
    id: input.id ?? crypto.randomUUID(),
    postId: post.id,
    imageIds: images.map((image) => image.id),
    title,
    caption: post.caption.trim(),
    tags,
    manifest,
    createdAt: exportedAt,
  }

  return { pkg, blob: buildZip(entries) }
}
