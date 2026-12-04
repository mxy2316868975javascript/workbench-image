/**
 * 导出清单：固定字段、页序和文件路径，未知授权直接阻断。
 * 纯函数，便于测试和导出前二次校验。
 */

import { AppError } from '../../errors.ts'
import type { AssetLicense, ContentPost, ExportManifest, QARecord, Template } from '../types.ts'

/** /images/01-page.png；页序号从 1 开始补零。 */
export function exportPagePath(index: number): string {
  return `images/${String(index + 1).padStart(2, '0')}-page.png`
}

export interface ExportPageImage {
  id: string
  pageId: string
  panelId: string | null
  width: number
  height: number
  license: AssetLicense
  /** 成页 PNG 字节，打包时写入 exportPagePath 对应的路径 */
  data: Uint8Array
}

export interface BuildManifestInput {
  post: ContentPost
  template: Template
  qa: QARecord
  images: ExportPageImage[]
  assets?: ExportManifest['assets']
  /** IPProfile.id；ContentPost 只存角色卡 id，没有时留空 */
  profileId?: string | null
  exportedAt?: number
}

function isKnownLicense(license: AssetLicense | undefined | null): license is Exclude<AssetLicense, 'unknown'> {
  return license === 'owned' || license === 'licensed' || license === 'generated'
}

/** 授权未知时抛 validation，detail 里列出具体条目，方便 UI 展示。 */
export function assertExportLicenses(input: {
  template: Template
  images: ExportPageImage[]
  assets?: ExportManifest['assets']
}): void {
  const unknown: string[] = []
  if (!isKnownLicense(input.template.license)) unknown.push(`模板 ${input.template.id}`)
  for (const image of input.images) {
    if (!isKnownLicense(image.license)) unknown.push(`成页 ${image.pageId}`)
  }
  for (const asset of input.assets ?? []) {
    if (!isKnownLicense(asset.license)) unknown.push(`素材 ${asset.id}`)
  }
  if (unknown.length > 0) {
    throw new AppError({
      kind: 'validation',
      message: '存在授权未知的素材，不能导出',
      detail: `${unknown.join('、')}；请先在素材库确认 license。`,
    })
  }
}

export function countQaChecks(qa: QARecord): { failed: number; passed: number } {
  let failed = 0
  let passed = 0
  for (const check of qa.checks) {
    if (check.status === 'failed') failed += 1
    else if (check.status === 'passed') passed += 1
  }
  return { failed, passed }
}

export function buildExportManifest(input: BuildManifestInput): ExportManifest {
  const { post, template, qa, images } = input
  const assets = input.assets ?? []
  assertExportLicenses({ template, images, assets })

  const orderedPages = [...post.pages].sort((a, b) => a.order - b.order)
  if (orderedPages.length === 0) {
    throw new AppError({ kind: 'validation', message: '没有可导出的页面' })
  }

  const imageByPage = new Map(images.map((image) => [image.pageId, image]))
  const manifestImages: ExportManifest['images'] = []
  const manifestPages: ExportManifest['pages'] = []

  orderedPages.forEach((page, index) => {
    const image = imageByPage.get(page.id)
    if (!image) {
      throw new AppError({
        kind: 'validation',
        message: `第 ${index + 1} 页缺少成页图片，不能导出`,
        detail: `pageId=${page.id}`,
      })
    }
    const path = exportPagePath(index)
    manifestPages.push({
      id: page.id,
      role: page.role,
      order: page.order,
      templateId: page.templateId,
      templateVersion: template.version,
      imageId: image.id,
    })
    manifestImages.push({
      id: image.id,
      path,
      pageId: page.id,
      panelId: image.panelId,
      width: image.width,
      height: image.height,
      license: image.license,
    })
  })

  const counts = countQaChecks(qa)
  return {
    format: 'workbench-content-post',
    version: 1,
    exportedAt: input.exportedAt ?? Date.now(),
    post: {
      id: post.id,
      title: post.title.trim(),
      version: post.version,
      status: post.status,
    },
    pages: manifestPages,
    ip: {
      characterId: post.ipCharacterId,
      profileId: input.profileId ?? null,
    },
    images: manifestImages,
    assets,
    qa: {
      status: qa.status,
      failed: counts.failed,
      passed: counts.passed,
    },
  }
}
