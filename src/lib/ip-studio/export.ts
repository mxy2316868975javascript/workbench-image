/**
 * 契约导出：YAML、manifest JSON、验收 Markdown 和交付 ZIP。
 * 对应上游 assets/templates/* 与 scripts/init_delivery_package.py 的产物结构。
 */
import { createZip } from '../zip'
import { buildAcceptanceRecord, buildManifest } from './contracts'
import { resolveGenBackground } from './asset-forms'
import { getIpStyle } from './styles'
import type {
  IpAsset,
  IpCharacterSpec,
  IpDeliveryManifest,
  IpPhoto,
  IpProject,
  IpRelease,
} from './types'

type YamlValue = string | number | boolean | null | undefined | YamlValue[] | { [key: string]: YamlValue }

function isPlainObject(value: unknown): value is Record<string, YamlValue> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function scalar(value: YamlValue): string {
  if (value === null || value === undefined) return 'null'
  if (typeof value === 'boolean' || typeof value === 'number') return String(value)
  // JSON 字符串转义同时是合法的 YAML 双引号字符串，能安全处理换行和中文。
  return JSON.stringify(value)
}

function yamlLines(value: YamlValue, indent: number): string[] {
  const pad = ' '.repeat(indent)
  if (Array.isArray(value)) {
    if (value.length === 0) return [`${pad}[]`]
    const lines: string[] = []
    for (const item of value) {
      if (Array.isArray(item) || isPlainObject(item)) {
        const child = yamlLines(item, indent + 2)
        if (child.length === 0) continue
        lines.push(`${pad}- ${child[0].slice(indent + 2)}`)
        lines.push(...child.slice(1))
      } else {
        lines.push(`${pad}- ${scalar(item)}`)
      }
    }
    return lines
  }
  if (isPlainObject(value)) {
    const entries = Object.entries(value)
    if (entries.length === 0) return [`${pad}{}`]
    const lines: string[] = []
    for (const [key, child] of entries) {
      if (Array.isArray(child) || isPlainObject(child)) {
        const nested = yamlLines(child, indent + 2)
        if ((Array.isArray(child) && child.length === 0) || (isPlainObject(child) && nested.length === 0)) {
          lines.push(`${pad}${key}: ${Array.isArray(child) ? '[]' : '{}'}`)
        } else {
          lines.push(`${pad}${key}:`)
          lines.push(...nested)
        }
      } else {
        lines.push(`${pad}${key}: ${scalar(child)}`)
      }
    }
    return lines
  }
  return [`${pad}${scalar(value)}`]
}

export function toYaml(value: YamlValue): string {
  return `${yamlLines(value, 0).join('\n')}\n`
}

export function buildInputBriefYaml(project: IpProject, photos: IpPhoto[]): string {
  const brief = project.brief
  const payload: YamlValue = {
    schema_version: brief.schemaVersion,
    brief_id: brief.briefId,
    status: brief.status,
    character_id: brief.characterId,
    output_root: brief.outputRoot,
    rights: {
      likeness_consent: brief.rights.likenessConsent,
      subject_authority: brief.rights.subjectAuthority,
      third_party_or_minor_consent: brief.rights.thirdPartyOrMinorConsent,
      intended_use: brief.rights.intendedUse,
      style_ledger_ref: brief.rights.styleLedgerRef,
      style_reference_mode: brief.rights.styleReferenceMode,
    },
    photos: photos.map((photo, index) => ({
      id: photo.id,
      source_ref: photo.sourceRef || `local-photo-${index + 1}`,
      role: photo.role,
      usable: photo.usable,
      notes: photo.notes,
    })),
    style: {
      id: brief.style.id,
      variant: brief.style.variant,
      spec_revision: brief.style.specRevision,
    },
    creative: {
      mode: brief.creative.mode,
      positioning: brief.creative.positioning,
      tone: brief.creative.tone,
      palette: brief.creative.palette,
      preserve: brief.creative.preserve,
      avoid: brief.creative.avoid,
    },
    scope: {
      requested_assets: [
        ...(brief.style.id === 'legacy'
          ? []
          : [
              {
                id: 'prototype',
                asset_form: getIpStyle(brief.style.id).capabilities.defaultPrototype,
                variation: 'neutral',
                target_background: resolveGenBackground(
                  getIpStyle(brief.style.id).capabilities.defaultPrototype,
                  getIpStyle(brief.style.id).defaults.background,
                ),
              },
            ]),
        ...brief.scope.requestedAssets.map((request) => ({
          id: request.id,
          asset_form: request.assetForm,
          variation: request.variation,
          target_background: request.targetBackground,
        })),
      ],
      preview_sheet: brief.scope.previewSheet,
    },
  }
  return toYaml(payload)
}

export function buildCharacterSpecYaml(spec: IpCharacterSpec): string {
  const payload: YamlValue = {
    schema_version: '1.0',
    character_id: spec.characterId,
    identity_version: spec.versionLabel,
    status: spec.status,
    derived_from: {
      brief_id: spec.derivedFrom.briefId,
      previous_version: spec.derivedFrom.previousVersion,
      change_note: spec.derivedFrom.changeNote,
    },
    identity_lock: {
      face_shape: spec.identityLock.faceShape,
      age_impression: spec.identityLock.ageImpression,
      hair: spec.identityLock.hair,
      eyes_and_glasses: spec.identityLock.eyesAndGlasses,
      skin_and_blush: spec.identityLock.skinAndBlush,
      outfit: spec.identityLock.outfit,
      accessories: spec.identityLock.accessories,
      proportions: spec.identityLock.proportions,
    },
    visual_lock: {
      style_id: spec.visualLock.styleId,
      style_variant: spec.visualLock.styleVariant,
      palette: spec.visualLock.palette,
      line_material: spec.visualLock.lineMaterial,
      background: spec.visualLock.background,
    },
    do_not_change: spec.doNotChange,
    mutable_fields: spec.mutableFields,
    generation_baseline: {
      identity_refs: spec.generationBaseline.identityRefs,
      style_refs: spec.generationBaseline.styleRefs,
      reference_mode: spec.generationBaseline.referenceMode,
      prompt: spec.generationBaseline.prompt,
      negative_prompt: spec.generationBaseline.negativePrompt,
      aspect_ratio: spec.generationBaseline.aspectRatio,
    },
    approved_anchor: {
      asset_id: spec.approvedAnchor.assetId,
      file: spec.approvedAnchor.file,
    },
    approval: {
      user_status: spec.approval.userStatus,
      approved_at: spec.approval.approvedAt,
    },
  }
  return toYaml(payload)
}

export function buildManifestJson(manifest: IpDeliveryManifest): string {
  return `${JSON.stringify(manifest, null, 2)}\n`
}

export function buildManifestForProject(options: {
  project: IpProject
  spec: IpCharacterSpec
  release: IpRelease
  assets: IpAsset[]
}): IpDeliveryManifest {
  return buildManifest(options)
}

function gateText(value: string): string {
  return value === 'pass' ? 'pass' : value === 'fail' ? 'fail' : 'pending'
}

function assetAlphaText(asset: IpAsset): string {
  if (!asset.alpha.required) return asset.alpha.actual ? 'actual true' : 'n/a'
  return asset.alpha.actual ? 'pass' : 'fail'
}

export function buildAcceptanceQaMarkdown(options: {
  project: IpProject
  spec: IpCharacterSpec
  release: IpRelease
  photos: IpPhoto[]
  assets: IpAsset[]
}): string {
  const { project, spec, release, assets, photos } = options
  const acceptance = buildAcceptanceRecord({ project, spec, release, photos, assets })
  const releaseAssets = assets.filter((asset) => release.assetIds.includes(asset.id))
  const lines: string[] = [
    `# 验收记录 · ip-${project.characterId}-${release.release}`,
    '',
    '## 发布前门槛',
    '',
    '| 检查项 | 结果 | 证据 |',
    '| --- | --- | --- |',
    `| 肖像授权已确认 | ${gateText(acceptance.gates.consent)} | input-brief rights |`,
    `| 身份图已通过预检 | ${gateText(acceptance.gates.photos)} | input-brief photos |`,
    `| 风格素材可用或已启用文字规范 | ${gateText(acceptance.gates.styleRights)} | style-asset-rights ledger |`,
    `| 已确认角色版本 | ${gateText(acceptance.gates.spec)} | character-spec-${spec.versionLabel} |`,
    '',
    '## 逐项资产质检',
    '',
    '| Asset | 人物锚点 | 风格规则 | 裁切/完整肢体 | 无文字水印 | 尺寸/格式 | 透明通道 | 结果 |',
    '| --- | --- | --- | --- | --- | --- | --- | --- |',
  ]
  for (const asset of releaseAssets) {
    lines.push(
      `| ${asset.id} | ${gateText(asset.qa.anchor)} | ${gateText(asset.qa.styleRules)} | ${gateText(asset.qa.framing)} | ${gateText(asset.qa.noText)} | ${gateText(asset.qa.facts)} | ${assetAlphaText(asset)} | ${asset.qaStatus} |`,
    )
  }
  lines.push(
    '',
    '## 失败修复',
    '',
    '| Asset | 失败项 | 本轮唯一允许修改项 | 重试次数 | 结果 |',
    '| --- | --- | --- | --- | --- |',
  )
  for (const fix of acceptance.fixes) {
    lines.push(
      `| ${fix.assetId} | ${fix.failedItem} | ${fix.allowedChange} | ${fix.retryCount} | ${gateText(fix.result)} |`,
    )
  }
  lines.push(
    '',
    '## 结论',
    '',
    `- AI 发布状态：${acceptance.aiStatus}（机器字段 + 人工 QA 汇总）`,
    `- 用户验收：${acceptance.userStatus}`,
    `- 用户反馈：${acceptance.feedback}`,
    '',
  )
  return lines.join('\n')
}

export interface IpDeliveryZipOptions {
  project: IpProject
  spec: IpCharacterSpec
  release: IpRelease
  assets: IpAsset[]
  photos: IpPhoto[]
  includePrivateBrief?: boolean
}

export interface IpDeliveryZipResult {
  filename: string
  blob: Blob
  manifest: IpDeliveryManifest
  warnings: string[]
}

function textBytes(value: string): Uint8Array {
  return new TextEncoder().encode(value)
}

async function blobBytes(blob: Blob): Promise<Uint8Array> {
  return new Uint8Array(await blob.arrayBuffer())
}

export async function buildDeliveryZip(options: IpDeliveryZipOptions): Promise<IpDeliveryZipResult> {
  const { project, spec, release, assets, photos } = options
  const manifest = buildManifest({ project, spec, release, assets })
  const releaseAssets = assets.filter((asset) => release.assetIds.includes(asset.id))
  const files: Record<string, Uint8Array> = {
    [`contracts/character-spec-${spec.versionLabel}.yaml`]: textBytes(buildCharacterSpecYaml(spec)),
    [`contracts/delivery-manifest-${release.release}.json`]: textBytes(buildManifestJson(manifest)),
    [`contracts/acceptance-qa-${release.release}.md`]: textBytes(
      buildAcceptanceQaMarkdown({ project, spec, release, photos, assets }),
    ),
  }
  if (options.includePrivateBrief) {
    files['contracts/input-brief.yaml'] = textBytes(buildInputBriefYaml(project, photos))
    for (let index = 0; index < photos.length; index += 1) {
      const photo = photos[index]
      const ext = photo.mime.includes('png') ? 'png' : photo.mime.includes('jpeg') ? 'jpg' : 'webp'
      files[`_private/photos/photo-${index + 1}.${ext}`] = await blobBytes(photo.blob)
    }
  }
  for (const asset of releaseAssets) {
    files[asset.file] = await blobBytes(asset.blob)
  }
  const zipped = createZip(
    Object.entries(files).map(([name, data]) => ({
      name,
      data,
    })),
  )
  const blob = zipped
  const warnings: string[] = []
  if (!options.includePrivateBrief) {
    warnings.push('交付包不包含原始照片和 input-brief.yaml；如需完整备份请使用“完整备份”。')
  } else {
    warnings.push('完整备份包含原始照片和 input-brief.yaml，请勿分享。')
  }
  return {
    filename: `ip-${project.characterId}-${release.release}.zip`,
    blob,
    manifest,
    warnings,
  }
}
