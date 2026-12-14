/** 链接导出包的纯逻辑：文件名、扩展名、缺图挑选和 manifest，方便单测。 */

export interface ImageRecordLike {
  index: number
  kind: string
}

export function extensionFor(mime: string): string {
  const value = mime.toLowerCase()
  if (value.includes('jpeg') || value.includes('jpg')) return 'jpg'
  if (value.includes('webp')) return 'webp'
  return 'png'
}

export function slugify(title: string): string {
  const slug = title
    .replace(/[\\/:*?"<>|\s]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 30)
  return slug || 'link'
}

export function packageFilename(title: string, date = new Date(), language: 'zh' | 'en' = 'zh'): string {
  const pad = (value: number) => String(value).padStart(2, '0')
  const stamp = `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}`
  return `link-${slugify(title)}-${language}-${stamp}.zip`
}

/** 按 imagePlan 序号挑图：sample 兜底，generated 优先覆盖同序号。 */
export function pickGenerated<T extends ImageRecordLike>(
  records: T[],
  indexes: number[],
  language: 'zh' | 'en' = 'zh',
): { picked: Array<{ index: number; record: T }>; missing: number[] } {
  const sampleKind = language === 'en' ? 'sample-en' : 'sample'
  const generatedKind = language === 'en' ? 'generated-en' : 'generated'
  const byIndex = new Map<number, T>()
  for (const row of records) {
    if (row.kind === sampleKind) byIndex.set(row.index, row)
  }
  for (const row of records) {
    if (row.kind === generatedKind) byIndex.set(row.index, row)
  }
  const picked: Array<{ index: number; record: T }> = []
  const missing: number[] = []
  for (const index of indexes) {
    const record = byIndex.get(index)
    if (record) picked.push({ index, record })
    else missing.push(index)
  }
  return { picked, missing }
}

export interface ManifestInput {
  title: string
  author: string
  platform: string
  url: string
  tags?: string[]
  coverLines?: string[]
  images: string[]
  missing: number[]
  imagesEn?: string[]
  missingEn?: number[]
  languages?: string[]
  exportedAt: number
}

export function buildManifest(input: ManifestInput): Record<string, unknown> {
  return {
    format: 'workbench-link-package',
    version: 1,
    exportedAt: new Date(input.exportedAt).toISOString(),
    title: input.title,
    author: input.author,
    platform: input.platform,
    url: input.url,
    tags: input.tags ?? [],
    coverLines: input.coverLines ?? [],
    images: input.images,
    missing: input.missing,
    ...(input.imagesEn ? { imagesEn: input.imagesEn } : {}),
    ...(input.missingEn ? { missingEn: input.missingEn } : {}),
    ...(input.languages ? { languages: input.languages } : {}),
  }
}
