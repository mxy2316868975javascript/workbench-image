/** 美甲导出包的纯逻辑：文件名、manifest、规格 JSON 与发布文案。 */

import { nailPlatformPreset } from './presets.ts'
import type { NailDraft } from './types.ts'

export interface NailExportImage {
  index: number
  slot: string
  file: string
  width?: number
  height?: number
}

export function nailSlugify(value: string): string {
  const slug = value
    .replace(/[\\/:*?"<>|#＃·\s]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
  return slug || 'press-on-nails'
}

export function nailPackageFilename(name: string, date = new Date()): string {
  return `nail-${nailSlugify(name)}-${filenameStamp(date)}.zip`
}

function filenameStamp(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}`
}

export function nailBatchPackageFilename(name: string, date = new Date()): string {
  return `nail-batch-${nailSlugify(name)}-${filenameStamp(date)}.zip`
}

export function nailBatchDesignDir(index: number, name: string): string {
  const order = String(index + 1).padStart(2, '0')
  return `${order}-${nailSlugify(name)}`
}

export function nailExtensionFor(mime: string): string {
  const value = mime.toLowerCase()
  if (value.includes('jpeg') || value.includes('jpg')) return 'jpg'
  if (value.includes('webp')) return 'webp'
  return 'png'
}

export function nailImageFileName(index: number, slot: string, extension: string): string {
  const order = String(index + 1).padStart(2, '0')
  return `${order}-${slot}.${extension}`
}

export function buildNailManifest(input: {
  draft: NailDraft
  images: NailExportImage[]
  exportedAt: number
  missing?: string[]
}): Record<string, unknown> {
  const platform = nailPlatformPreset(input.draft.platform)
  return {
    format: 'workbench-nail-package',
    version: 1,
    exportedAt: new Date(input.exportedAt).toISOString(),
    mode: input.draft.mode,
    name: input.draft.name,
    brand: input.draft.brand,
    sku: input.draft.sku,
    platform: input.draft.platform,
    platformLabel: platform.label,
    language: 'en',
    spec: { ...input.draft.spec },
    copy: {
      title: input.draft.copy.title,
      description: input.draft.copy.description,
      tags: [...input.draft.copy.tags],
    },
    images: input.images,
    missing: input.missing ?? [],
  }
}

export function buildNailSpecJson(draft: NailDraft, images: NailExportImage[]): Record<string, unknown> {
  return {
    mode: draft.mode,
    name: draft.name,
    brand: draft.brand,
    sku: draft.sku,
    platform: draft.platform,
    language: 'en',
    spec: { ...draft.spec },
    designPrompt: draft.designPrompt,
    copy: {
      title: draft.copy.title,
      description: draft.copy.description,
      tags: [...draft.copy.tags],
    },
    images,
  }
}

export function buildNailListingMarkdown(draft: NailDraft): string {
  const title =
    draft.copy.title.trim() ||
    draft.name.trim() ||
    [draft.brand, draft.sku].filter(Boolean).join(' ') ||
    'Press-on nails'
  const tags = draft.copy.tags
    .map((tag) => tag.replace(/^#+/, '').trim())
    .filter(Boolean)
    .map((tag) => `#${tag}`)
    .join(' ')
  const sections = [`# ${title}`]
  if (draft.copy.description.trim()) sections.push(draft.copy.description.trim())
  if (tags) sections.push(tags)
  return sections.join('\n\n')
}

export interface NailBatchDesignManifest {
  index: number
  name: string
  sku: string
  directory: string
  conceptCode: string | null
  conceptName: string | null
  images: NailExportImage[]
}

export function buildNailBatchManifest(input: {
  batch: { id: string; name: string; size: number; createdAt: string }
  designs: NailBatchDesignManifest[]
  exportedAt: number
}): Record<string, unknown> {
  return {
    format: 'workbench-nail-batch-package',
    version: 1,
    exportedAt: new Date(input.exportedAt).toISOString(),
    batch: {
      id: input.batch.id,
      name: input.batch.name,
      size: input.batch.size,
      createdAt: input.batch.createdAt,
    },
    designs: input.designs.map((design) => ({
      ...design,
      images: design.images.map((image) => ({ ...image })),
    })),
  }
}
