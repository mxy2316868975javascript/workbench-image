/**
 * 交付清单校验器。
 *
 * 逐条移植上游 scripts/validate_delivery.py 的机器可检查规则：
 * schema、状态、契约路径、资产 id/role/file、PNG 格式、真实像素尺寸、
 * 透明通道、QA 状态、SHA-256、至少一个 source_asset、授权门禁。
 */
import {
  IP_ASSET_FILENAME_RE,
  IP_SCHEMA_VERSION,
  type IpDeliveryManifest,
  type IpValidationInput,
  type IpValidationResult,
} from './types'

const ALLOWED_DELIVERY_STATUS = new Set(['draft', 'qa_passed', 'accepted', 'superseded'])
const ALLOWED_ASSET_ROLE = new Set(['source_asset', 'preview'])
const ALLOWED_QA_STATUS = new Set(['pending', 'pass', 'fail', 'rework'])

/** 等价于 Python 的 safe_child：拒绝绝对路径和任何 .. 穿越。 */
export function isSafeRelativePath(path: string): boolean {
  if (!path || path.startsWith('/') || path.startsWith('\\') || /^[a-zA-Z]:[\\/]/.test(path)) {
    return false
  }
  const normalized = path.replace(/\\/g, '/')
  return normalized.split('/').every((segment) => segment !== '..' && segment !== '')
}

function sameSize(left: unknown, right: [number, number] | undefined): boolean {
  if (!Array.isArray(left) || left.length !== 2 || !right) return false
  return Number(left[0]) === right[0] && Number(left[1]) === right[1]
}

function sizeText(size: unknown): string {
  return Array.isArray(size) ? `[${size.map(String).join(', ')}]` : String(size)
}

export function validateIpDelivery(input: IpValidationInput): IpValidationResult {
  const errors: string[] = []
  const warnings: string[] = []
  const manifest: IpDeliveryManifest = input.manifest

  if (manifest.schema_version !== IP_SCHEMA_VERSION) {
    errors.push(`schema_version must be '${IP_SCHEMA_VERSION}'.`)
  }

  const status = manifest.status
  if (!ALLOWED_DELIVERY_STATUS.has(status)) {
    errors.push(`status must be one of ${[...ALLOWED_DELIVERY_STATUS].sort().join(', ')}.`)
  } else if (input.ready && status !== 'qa_passed' && status !== 'accepted') {
    errors.push('--ready requires delivery status qa_passed or accepted.')
  }

  const contractPaths: Array<[string, boolean]> = [
    ['character_spec', input.characterSpecExists],
    ['acceptance_qa', input.acceptanceQaExists],
  ]
  for (const [field, exists] of contractPaths) {
    const value = manifest[field as 'character_spec' | 'acceptance_qa']
    if (!value || typeof value !== 'string') {
      errors.push(`${field} must be a non-empty relative path.`)
      continue
    }
    if (!isSafeRelativePath(value)) {
      errors.push(`${field} escapes delivery root.`)
    } else if (!exists) {
      errors.push(`${field} does not exist: ${value}`)
    }
  }

  const assets = manifest.assets
  if (!Array.isArray(assets) || assets.length === 0) {
    errors.push('assets must be a non-empty list.')
    return { errors, warnings }
  }

  const seenIds = new Set<string>()
  let sourceAssets = 0

  assets.forEach((asset, index) => {
    const label = `assets[${index}]`
    if (!asset || typeof asset !== 'object') {
      errors.push(`${label} must be an object.`)
      return
    }

    const assetId = asset.id
    if (!assetId || typeof assetId !== 'string') {
      errors.push(`${label}.id must be a non-empty string.`)
    } else if (seenIds.has(assetId)) {
      errors.push(`Duplicate asset id: ${assetId}`)
    } else {
      seenIds.add(assetId)
    }

    const role = asset.role
    if (!ALLOWED_ASSET_ROLE.has(role)) {
      errors.push(`${label}.role must be one of ${[...ALLOWED_ASSET_ROLE].sort().join(', ')}.`)
    } else if (role === 'source_asset') {
      sourceAssets += 1
    }

    const relativeFile = asset.file
    if (!relativeFile || typeof relativeFile !== 'string') {
      errors.push(`${label}.file must be a non-empty relative path.`)
      return
    }
    if (!isSafeRelativePath(relativeFile)) {
      errors.push(`${label}.file escapes delivery root.`)
      return
    }
    const facts = input.files[relativeFile]
    if (!facts?.exists) {
      errors.push(`${label}.file does not exist: ${relativeFile}`)
      return
    }

    if (role === 'source_asset' && !IP_ASSET_FILENAME_RE.test(relativeFile.split('/').pop() ?? '')) {
      errors.push(`${label}.file must end with -v<N>-r<N>.png.`)
    }

    if (asset.format !== 'png' || facts.format !== 'PNG') {
      errors.push(`${label}.format must be png and the actual file must be PNG.`)
    }

    if (!sameSize(asset.pixel_size, facts.pixelSize)) {
      errors.push(
        `${label}.pixel_size ${sizeText(asset.pixel_size)} does not match actual ${sizeText(facts.pixelSize)}.`,
      )
    }

    const alpha = asset.alpha
    if (!alpha || typeof alpha !== 'object') {
      errors.push(`${label}.alpha must be an object with required and actual fields.`)
    } else {
      if (typeof alpha.required !== 'boolean') {
        errors.push(`${label}.alpha.required must be boolean.`)
      }
      if (alpha.actual !== Boolean(facts.hasAlpha)) {
        errors.push(`${label}.alpha.actual must be ${Boolean(facts.hasAlpha)} for the delivered file.`)
      }
      if (alpha.required === true && !facts.hasAlpha) {
        errors.push(`${label} requires real transparent pixels but has none.`)
      }
    }

    const qaStatus = asset.qa_status
    if (!ALLOWED_QA_STATUS.has(qaStatus)) {
      errors.push(`${label}.qa_status must be one of ${[...ALLOWED_QA_STATUS].sort().join(', ')}.`)
    } else if (input.ready && role === 'source_asset' && qaStatus !== 'pass') {
      errors.push(`${label} is a source asset but has not passed QA.`)
    }

    const suppliedHash = asset.sha256 ?? ''
    const actualHash = facts.sha256 ?? ''
    if (suppliedHash && suppliedHash !== actualHash) {
      errors.push(`${label}.sha256 does not match the file.`)
    } else if (input.ready && role === 'source_asset' && !suppliedHash) {
      errors.push(`${label}.sha256 is required for a ready source asset.`)
    } else if (!suppliedHash) {
      warnings.push(`${label}.sha256 is empty; computed value: ${actualHash}`)
    }
  })

  if (sourceAssets === 0) {
    errors.push('At least one source_asset is required; preview assets cannot be delivery sources.')
  }

  const rights = manifest.rights_gate
  if (!rights || typeof rights !== 'object') {
    errors.push('rights_gate must be an object.')
  } else if (input.ready && rights.likeness_consent !== 'confirmed') {
    errors.push('--ready requires rights_gate.likeness_consent to be confirmed.')
  }

  return { errors, warnings }
}
