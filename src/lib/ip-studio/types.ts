/**
 * 个人 IP 工坊领域类型。
 *
 * 字段命名对内使用 camelCase，导出 YAML/JSON 时再映射到上游契约的
 * snake_case，保证 UI、存储和契约互不耦合。
 */
import type { ReverseIpCharacter } from '../types'
import type { IpTemplateId } from '../ip-template'

export const IP_SCHEMA_VERSION = '1.0' as const
export const IP_MAX_PROJECTS = 30
export const IP_MAX_PHOTOS = 2
export const IP_PHOTO_MAX_BYTES = 20 * 1024 * 1024
export const IP_MAX_RETRIES = 2
export const IP_ASSET_FILENAME_RE = /-v\d+-r\d+\.png$/i
export const IP_CHARACTER_ID_RE = /^[a-z0-9][a-z0-9-]{0,62}$/

export const IP_STYLE_IDS = ['IP-01', 'IP-02', 'IP-03', 'IP-04', 'IP-05', 'IP-06'] as const
export type IpStyleId = (typeof IP_STYLE_IDS)[number]
/** 旧版 IP 没有新风格编码，只用于兼容投影。 */
export type IpStyleSelectionId = IpStyleId | 'legacy'

export const IP_ASSET_FORMS = [
  'avatar',
  'bust_sticker',
  'full_body',
  'full_body_sticker',
  'outfit_variant',
  'scene_card',
  'cover_card',
] as const
export type IpAssetForm = (typeof IP_ASSET_FORMS)[number]
export type IpAssetFormOrPreview = IpAssetForm | 'preview_sheet'

export type IpMutableField = 'expression' | 'pose' | 'gesture' | 'required_prop'
export const IP_MUTABLE_FIELDS: IpMutableField[] = ['expression', 'pose', 'gesture', 'required_prop']

export type IpAlphaRequirement = 'preferred' | 'required' | 'not_required'
export type IpQaStatus = 'pending' | 'pass' | 'fail' | 'rework'
export type IpQaCheckResult = 'pending' | 'pass' | 'fail'
export type IpReleaseStatus = 'draft' | 'qa_passed' | 'accepted' | 'superseded'
export type IpSpecKind = 'draft' | 'frozen'
export type IpSpecStatus = 'draft' | 'approved' | 'superseded'
export type IpProjectStatus = 'active' | 'archived' | 'legacy'
export type IpPhotoRole = 'primary_identity' | 'optional_feature_check'
export type IpPhotoUsable = 'pending' | 'usable' | 'unusable'

export interface IpPhoto {
  id: string
  projectId: string
  blob: Blob
  thumb: Blob
  mime: string
  width: number
  height: number
  role: IpPhotoRole
  usable: IpPhotoUsable
  notes: string
  sourceRef: string
  createdAt: number
  updatedAt: number
}

export interface IpRights {
  likenessConsent: 'pending' | 'confirmed'
  subjectAuthority: 'self' | 'authorized_third_party' | 'minor_guardian'
  thirdPartyOrMinorConsent: 'not_applicable' | 'pending' | 'confirmed'
  intendedUse: 'personal' | 'commercial' | 'client_work' | 'other'
  styleLedgerRef: string
  styleReferenceMode: 'text_spec_only' | 'cleared'
}

export interface IpCreative {
  mode: 'quick_avatar' | 'reusable_ip'
  positioning: string
  tone: string
  palette: string[]
  preserve: string[]
  avoid: string[]
}

export interface IpAssetRequest {
  id: string
  assetForm: IpAssetForm
  variation: string
  targetBackground: string
  mutableField: IpMutableField
  requiredProp?: string
  notes?: string
  /** 全身资产若下装/鞋子不明确，必须勾选“按角色卡中性补全”。 */
  lowerGarmentConfirmed?: boolean
  /** 内部字段：本轮生成任务，不写入契约。 */
  taskId?: string
  attempt?: number
}

export interface IpBriefScope {
  requestedAssets: IpAssetRequest[]
  previewSheet: boolean
}

export interface IpInputBrief {
  schemaVersion: typeof IP_SCHEMA_VERSION
  briefId: string
  status: 'draft' | 'ready'
  characterId: string
  outputRoot: string
  rights: IpRights
  style: {
    id: IpStyleSelectionId
    variant: string
    specRevision: typeof IP_SCHEMA_VERSION
  }
  creative: IpCreative
  scope: IpBriefScope
}

export interface IpIdentityLock {
  faceShape: string
  ageImpression: string
  hair: string
  eyesAndGlasses: string
  skinAndBlush: string
  outfit: string
  accessories: string[]
  proportions: string
}

export interface IpVisualLock {
  styleId: IpStyleSelectionId
  styleVariant: string
  palette: string[]
  lineMaterial: string
  background: string
}

export interface IpGenerationBaseline {
  identityRefs: string[]
  styleRefs: string[]
  referenceMode: 'text_spec_only' | 'cleared'
  prompt: string
  negativePrompt: string
  aspectRatio: string
}

export interface IpCharacterSpec {
  id: string
  projectId: string
  characterId: string
  versionLabel: string
  identityVersion: string
  status: IpSpecStatus
  kind: IpSpecKind
  derivedFrom: {
    briefId: string
    previousVersion: string | null
    changeNote: string
  }
  identityLock: IpIdentityLock
  visualLock: IpVisualLock
  doNotChange: string[]
  mutableFields: IpMutableField[]
  generationBaseline: IpGenerationBaseline
  approvedAnchor: {
    assetId: string | null
    file: string | null
  }
  approval: {
    userStatus: 'pending' | 'approved'
    approvedAt: number | null
  }
  /** 原型生成任务；候选图采用后清空。 */
  candidateTaskId?: string
  candidateImageIds?: string[]
  candidateAssetId?: string
  createdAt: number
  updatedAt: number
}

export interface IpAssetQa {
  anchor: IpQaCheckResult
  styleRules: IpQaCheckResult
  framing: IpQaCheckResult
  noText: IpQaCheckResult
  facts: IpQaCheckResult
  alpha: IpQaCheckResult
  notes: string
}

export interface IpAsset {
  id: string
  projectId: string
  characterId: string
  specVersion: string
  release: string
  role: 'source_asset' | 'preview'
  file: string
  assetForm: IpAssetFormOrPreview
  variation: string
  mutableField?: IpMutableField
  background: string
  format: 'png'
  pixelSize: [number, number]
  alpha: {
    required: boolean
    actual: boolean
  }
  qaStatus: IpQaStatus
  qa: IpAssetQa
  sha256: string
  blob: Blob
  thumb: Blob
  prompt: string
  negativePrompt: string
  sourceSpec: string
  taskId?: string
  retryTaskId?: string
  requestId?: string
  attempt: number
  retryCount: number
  notes?: string
  createdAt: number
  updatedAt: number
  supersededBy?: string
}

export interface IpAcceptanceRecord {
  release: string
  gates: {
    consent: IpQaCheckResult
    photos: IpQaCheckResult
    styleRights: IpQaCheckResult
    spec: IpQaCheckResult
  }
  assetResults: Array<{
    assetId: string
    result: IpQaCheckResult
    note?: string
  }>
  fixes: Array<{
    assetId: string
    failedItem: string
    allowedChange: string
    retryCount: number
    result: IpQaCheckResult
  }>
  aiStatus: 'pending' | 'pass' | 'rework'
  userStatus: 'pending' | 'accepted' | 'rework'
  feedback: string
  updatedAt: number
}

export interface IpRelease {
  id: string
  projectId: string
  release: string
  specVersion: string
  status: IpReleaseStatus
  assetIds: string[]
  previewAssetId?: string
  acceptance: IpAcceptanceRecord
  createdAt: number
  updatedAt: number
}

/** 旧版 IP 的原始字段，只用于组图投影与升级提示。 */
export interface IpLegacyDescription {
  name: string
  brief: string
  appearance: string
  outfit: string
  colors: string
  personality: string
  styleNote?: string
}

export interface IpProject {
  id: string
  characterId: string
  name: string
  status: IpProjectStatus
  brief: IpInputBrief
  specs: IpCharacterSpec[]
  releases: IpRelease[]
  activeSpecId?: string
  currentDraftId?: string
  currentReleaseId?: string
  legacySourceId?: string
  legacyDescription?: IpLegacyDescription
  createdAt: number
  updatedAt: number
}

/** 反推组图使用的 IP 投影；保留 sheetBlob 字段名以兼容现有 Prompt/测试。 */
export interface GroupIpProfile {
  id: string
  name: string
  brief: string
  appearance: string
  outfit: string
  colors: string
  personality: string
  styleNote?: string
  /** 内置模板 IP 可以没有设定表，Prompt 直接用模板锁；有图时仍作为参考图。 */
  sheetBlob?: Blob
  anchorAssetId: string
  specVersion: string
  styleId: IpStyleSelectionId
  /** 内置模板 id；有值时身份、画风与配色比例以模板为准 */
  templateId?: IpTemplateId
  updatedAt: number
  legacy: boolean
  /** anchor 是否通过完整 QA；快速创建为 false，仅做展示 */
  verified: boolean
}

export interface IpManifestAsset {
  id: string
  role: 'source_asset' | 'preview'
  file: string
  asset_form: IpAssetFormOrPreview
  source_spec: string
  format: 'png'
  pixel_size: [number, number]
  alpha: {
    required: boolean
    actual: boolean
  }
  background: string
  qa_status: IpQaStatus
  sha256: string
}

export interface IpDeliveryManifest {
  schema_version: typeof IP_SCHEMA_VERSION
  delivery_id: string
  character_id: string
  release: string
  status: IpReleaseStatus
  character_spec: string
  acceptance_qa: string
  rights_gate: {
    likeness_consent: string
    style_ledger_ref: string
    style_reference_mode: string
  }
  assets: IpManifestAsset[]
  user_acceptance: {
    status: string
    accepted_at: number | null
    feedback: string
  }
}

export interface IpImageFacts {
  format: 'PNG' | 'JPEG' | 'WEBP' | 'UNKNOWN'
  pixelSize: [number, number]
  hasAlpha: boolean
  sha256: string
}

/** 校验器只依赖这份文件事实，便于单测注入，不强依赖 Canvas。 */
export interface IpDeliveryFileFacts {
  exists: boolean
  format?: string
  pixelSize?: [number, number]
  hasAlpha?: boolean
  sha256?: string
}

export interface IpValidationInput {
  manifest: IpDeliveryManifest
  ready: boolean
  files: Record<string, IpDeliveryFileFacts>
  characterSpecExists: boolean
  acceptanceQaExists: boolean
}

export interface IpValidationResult {
  errors: string[]
  warnings: string[]
}

export interface IpStyleCapabilities {
  defaultPrototype: IpAssetForm
  supportedForms: IpAssetForm[]
  conditionalForms: IpAssetForm[]
  unsupportedForms: IpAssetForm[]
}

export interface IpStyleSpec {
  id: IpStyleId
  displayName: string
  referenceGroup: string
  referenceAssets: string[]
  visualSummary: string
  bestFor: string
  conditionalNote?: string
  capabilities: IpStyleCapabilities
  defaults: {
    aspectRatio: string
    background: string
  }
  renderRules: string[]
  negativeRules: string[]
  qa: string[]
  variants?: Record<string, { selectionRequired: boolean; referenceAssets: string[] }>
}

export interface IpAssetFormSpec {
  id: IpAssetFormOrPreview
  targetPixelSize?: [number, number]
  aspectRatio?: string
  format: 'png'
  alpha: IpAlphaRequirement
  subjectCount?: number
  framing: string
  safePadding?: string
  textAllowed: boolean
  role?: 'review_only'
  sourceOfTruth?: boolean
  generatedFrom?: string
}

export type IpLegacyCharacter = ReverseIpCharacter
