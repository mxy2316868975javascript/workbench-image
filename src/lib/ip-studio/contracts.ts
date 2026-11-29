/**
 * IP 工坊契约与版本规则。
 *
 * 对应上游：
 * - assets/templates/input-brief.yaml
 * - assets/templates/character-spec.yaml
 * - assets/templates/delivery-manifest.json
 * - assets/templates/acceptance-qa.md
 * - references/delivery-contract.md
 */
import { uid } from '../image-utils'
import {
  assetAspectRatio,
  assetRequiresAlpha,
  isFullFigureForm,
  requestedBackgroundForForm,
} from './asset-forms'
import { getFormSupport, getIpStyle, styleReferenceMode } from './styles'
import {
  IP_ASSET_FILENAME_RE,
  IP_CHARACTER_ID_RE,
  IP_MAX_RETRIES,
  IP_SCHEMA_VERSION,
  type GroupIpProfile,
  type IpAcceptanceRecord,
  type IpAsset,
  type IpAssetForm,
  type IpAssetRequest,
  type IpCharacterSpec,
  type IpDeliveryManifest,
  type IpIdentityLock,
  type IpInputBrief,
  type IpLegacyCharacter,
  type IpLegacyDescription,
  type IpMutableField,
  type IpPhoto,
  type IpProject,
  type IpQaCheckResult,
  type IpRelease,
  type IpReleaseStatus,
  type IpStyleId,
  type IpVisualLock,
} from './types'

function now(): number {
  return Date.now()
}

function pick(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isBlob(value: unknown): value is Blob {
  return typeof Blob !== 'undefined' && value instanceof Blob
}

function stringList(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value.map((entry) => pick(entry)).filter(Boolean)
}

export function slugifyCharacterId(value: string): string {
  const slug = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 63)
  if (IP_CHARACTER_ID_RE.test(slug)) return slug
  return `ip-${Date.now().toString(36)}`
}

export function nextVersionLabel(labels: string[], prefix: 'd' | 'v' | 'r'): string {
  let max = 0
  for (const label of labels) {
    const match = new RegExp(`^${prefix}(\\d+)$`).exec(label)
    if (match) max = Math.max(max, Number(match[1]))
  }
  return `${prefix}${max + 1}`
}

export function nextDraftVersion(project: Pick<IpProject, 'specs'>): string {
  return nextVersionLabel(
    project.specs.map((spec) => spec.versionLabel),
    'd',
  )
}

export function nextFrozenVersion(project: Pick<IpProject, 'specs'>): string {
  return nextVersionLabel(
    project.specs.map((spec) => spec.versionLabel),
    'v',
  )
}

export function nextReleaseVersion(project: Pick<IpProject, 'releases'>): string {
  return nextVersionLabel(
    project.releases.map((release) => release.release),
    'r',
  )
}

export function createEmptyIdentityLock(): IpIdentityLock {
  return {
    faceShape: '',
    ageImpression: '',
    hair: '',
    eyesAndGlasses: '',
    skinAndBlush: '',
    outfit: '',
    accessories: [],
    proportions: '',
  }
}

export function createEmptyVisualLock(styleId: IpStyleId = 'IP-01'): IpVisualLock {
  return {
    styleId,
    styleVariant: 'default',
    palette: [],
    lineMaterial: '',
    background: '',
  }
}

export function createInputBrief(options: {
  characterId: string
  name?: string
  styleId?: IpStyleId
}): IpInputBrief {
  const characterId = slugifyCharacterId(options.characterId)
  const styleId = options.styleId ?? 'IP-01'
  return {
    schemaVersion: IP_SCHEMA_VERSION,
    briefId: `ip-${characterId}-${new Date().toISOString().slice(0, 10)}`,
    status: 'draft',
    characterId,
    outputRoot: `outputs/${characterId}`,
    rights: {
      likenessConsent: 'pending',
      subjectAuthority: 'self',
      thirdPartyOrMinorConsent: 'not_applicable',
      intendedUse: 'personal',
      styleLedgerRef: 'references/style-asset-rights.yaml',
      styleReferenceMode: styleReferenceMode(styleId),
    },
    style: {
      id: styleId,
      variant: 'default',
      specRevision: IP_SCHEMA_VERSION,
    },
    creative: {
      mode: 'reusable_ip',
      positioning: '',
      tone: '',
      palette: [],
      preserve: [],
      avoid: [],
    },
    scope: {
      requestedAssets: [],
      previewSheet: false,
    },
  }
}

export function createDraftSpec(options: {
  projectId: string
  characterId: string
  briefId: string
  styleId: IpStyleId
  versionLabel: string
  previousVersion?: string | null
  changeNote?: string
}): IpCharacterSpec {
  const createdAt = now()
  return {
    id: uid('ips_'),
    projectId: options.projectId,
    characterId: options.characterId,
    versionLabel: options.versionLabel,
    identityVersion: options.versionLabel,
    status: 'draft',
    kind: 'draft',
    derivedFrom: {
      briefId: options.briefId,
      previousVersion: options.previousVersion ?? null,
      changeNote: options.changeNote ?? '',
    },
    identityLock: createEmptyIdentityLock(),
    visualLock: createEmptyVisualLock(options.styleId),
    doNotChange: [],
    mutableFields: ['expression', 'pose', 'gesture', 'required_prop'],
    generationBaseline: {
      identityRefs: [],
      styleRefs: [],
      referenceMode: styleReferenceMode(options.styleId),
      prompt: '',
      negativePrompt: '',
      aspectRatio: assetAspectRatio(getIpStyle(options.styleId).capabilities.defaultPrototype) ?? '',
    },
    approvedAnchor: { assetId: null, file: null },
    approval: { userStatus: 'pending', approvedAt: null },
    createdAt,
    updatedAt: createdAt,
  }
}

export function deriveDraftFromFrozen(
  project: IpProject,
  frozen: IpCharacterSpec,
  changeNote: string,
): IpCharacterSpec {
  const draft = createDraftSpec({
    projectId: project.id,
    characterId: project.characterId,
    briefId: project.brief.briefId,
    styleId: project.brief.style.id === 'legacy' ? 'IP-01' : project.brief.style.id,
    versionLabel: nextDraftVersion(project),
    previousVersion: frozen.versionLabel,
    changeNote,
  })
  draft.identityLock = { ...frozen.identityLock, accessories: [...frozen.identityLock.accessories] }
  draft.visualLock = { ...frozen.visualLock, palette: [...frozen.visualLock.palette] }
  draft.doNotChange = [...frozen.doNotChange]
  draft.mutableFields = [...frozen.mutableFields]
  draft.generationBaseline = {
    ...frozen.generationBaseline,
    identityRefs: [...frozen.generationBaseline.identityRefs],
    styleRefs: [...frozen.generationBaseline.styleRefs],
  }
  return draft
}

export function freezeDraft(
  project: IpProject,
  draft: IpCharacterSpec,
  anchorAsset: Pick<IpAsset, 'id' | 'file'>,
): IpCharacterSpec {
  const createdAt = now()
  return {
    ...draft,
    id: uid('ips_'),
    versionLabel: nextFrozenVersion(project),
    identityVersion: nextFrozenVersion(project),
    status: 'approved',
    kind: 'frozen',
    derivedFrom: {
      ...draft.derivedFrom,
      previousVersion: draft.derivedFrom.previousVersion ?? null,
    },
    identityLock: { ...draft.identityLock, accessories: [...draft.identityLock.accessories] },
    visualLock: { ...draft.visualLock, palette: [...draft.visualLock.palette] },
    doNotChange: [...draft.doNotChange],
    mutableFields: [...draft.mutableFields],
    generationBaseline: {
      ...draft.generationBaseline,
      identityRefs: [...draft.generationBaseline.identityRefs],
      styleRefs: [...draft.generationBaseline.styleRefs],
    },
    approvedAnchor: { assetId: anchorAsset.id, file: anchorAsset.file },
    approval: { userStatus: 'approved', approvedAt: createdAt },
    candidateImageIds: undefined,
    candidateTaskId: undefined,
    createdAt,
    updatedAt: createdAt,
  }
}

export function createRelease(project: IpProject, spec: IpCharacterSpec): IpRelease {
  const createdAt = now()
  return {
    id: uid('ipr_'),
    projectId: project.id,
    release: nextReleaseVersion(project),
    specVersion: spec.versionLabel,
    status: 'draft',
    assetIds: [],
    acceptance: createEmptyAcceptance(nextReleaseVersion(project)),
    createdAt,
    updatedAt: createdAt,
  }
}

export function createEmptyAcceptance(release: string): IpAcceptanceRecord {
  return {
    release,
    gates: {
      consent: 'pending',
      photos: 'pending',
      styleRights: 'pending',
      spec: 'pending',
    },
    assetResults: [],
    fixes: [],
    aiStatus: 'pending',
    userStatus: 'pending',
    feedback: '',
    updatedAt: now(),
  }
}

export function getSpecByLabel(project: IpProject, label: string): IpCharacterSpec | undefined {
  return project.specs.find((spec) => spec.versionLabel === label)
}

export function getActiveFrozenSpec(project: IpProject): IpCharacterSpec | undefined {
  if (!project.activeSpecId) return undefined
  return project.specs.find((spec) => spec.id === project.activeSpecId && spec.kind === 'frozen')
}

export function getCurrentDraft(project: IpProject): IpCharacterSpec | undefined {
  if (!project.currentDraftId) return undefined
  return project.specs.find((spec) => spec.id === project.currentDraftId && spec.kind === 'draft')
}

export function getReleaseById(project: IpProject, releaseId: string): IpRelease | undefined {
  return project.releases.find((release) => release.id === releaseId)
}

export function getCurrentRelease(project: IpProject): IpRelease | undefined {
  return project.currentReleaseId
    ? project.releases.find((release) => release.id === project.currentReleaseId)
    : project.releases[0]
}

export function specLocksChanged(
  left: Pick<IpCharacterSpec, 'identityLock' | 'visualLock' | 'doNotChange'>,
  right: Pick<IpCharacterSpec, 'identityLock' | 'visualLock' | 'doNotChange'>,
): boolean {
  return (
    JSON.stringify(left.identityLock) !== JSON.stringify(right.identityLock) ||
    JSON.stringify(left.visualLock) !== JSON.stringify(right.visualLock) ||
    JSON.stringify(left.doNotChange) !== JSON.stringify(right.doNotChange)
  )
}

export function isBriefReady(brief: IpInputBrief, photos: IpPhoto[]): boolean {
  return buildBriefGate(brief, photos).length === 0
}

/** 简报门禁：授权、照片可用性、风格和资产范围（不检查 status）。 */
export function buildBriefContentGate(brief: IpInputBrief, photos: IpPhoto[]): string[] {
  const errors: string[] = []
  if (brief.rights.likenessConsent !== 'confirmed') {
    errors.push('请先确认肖像授权：只有确认有权使用照片后才能继续。')
  }
  if (
    brief.rights.subjectAuthority !== 'self' &&
    brief.rights.thirdPartyOrMinorConsent !== 'confirmed'
  ) {
    errors.push('照片包含他人或未成年人时，需要确认已取得适当授权。')
  }
  const primary = photos.find((photo) => photo.role === 'primary_identity')
  if (!primary) {
    errors.push('至少上传一张主身份照片（primary_identity）。')
  } else if (primary.usable !== 'usable') {
    errors.push('主身份照片还没有通过预检并标记为可用。')
  }
  if (photos.some((photo) => photo.usable === 'unusable')) {
    errors.push('有照片被标记为不可用，请移除或更换后再继续。')
  }
  if (photos.length > 2) {
    errors.push('身份照片最多 2 张：一张主图 + 一张可选辅助图。')
  }
  if (brief.style.id === 'legacy') {
    errors.push('旧版 IP 没有风格编码，请先补齐为完整 IP。')
  }
  if (brief.scope.requestedAssets.length > 0) {
    for (const request of brief.scope.requestedAssets) {
      if (brief.style.id === 'legacy') continue
      const support = getFormSupport(brief.style.id, request.assetForm)
      if (support === 'unsupported') {
        errors.push(`风格 ${brief.style.id} 不支持资产形态 ${request.assetForm}。`)
      }
    }
  }
  return errors
}

export function buildBriefGate(brief: IpInputBrief, photos: IpPhoto[]): string[] {
  const errors = buildBriefContentGate(brief, photos)
  if (brief.status !== 'ready') {
    errors.push('请先完成并保存任务简报（status 为 ready）。')
  }
  return errors
}

/** 原型门禁：简报就绪 + 有草稿 + 生图模型。 */
export function buildPrototypeGate(options: {
  project: IpProject
  photos: IpPhoto[]
  spec: IpCharacterSpec | undefined
  hasImageModel: boolean
  conditionalConfirmed?: boolean
}): string[] {
  const errors = buildBriefGate(options.project.brief, options.photos)
  if (!options.spec) errors.push('缺少人物原型草稿 dN。')
  if (options.project.brief.style.id !== 'legacy') {
    const support = getFormSupport(
      options.project.brief.style.id,
      getIpStyle(options.project.brief.style.id).capabilities.defaultPrototype,
    )
    if (support === 'unsupported') {
      errors.push('当前风格不支持默认原型形态。')
    }
  }
  if (!options.hasImageModel) errors.push('还没有配置主生图模型。')
  return errors
}

export function buildAssetGate(options: {
  project: IpProject
  spec: IpCharacterSpec | undefined
  request: Pick<IpAssetRequest, 'assetForm' | 'lowerGarmentConfirmed'>
  conditionalConfirmed: boolean
  hasImageModel: boolean
  anchorBlob?: Blob
}): string[] {
  const errors: string[] = []
  const brief = options.project.brief
  if (brief.rights.likenessConsent !== 'confirmed') {
    errors.push('肖像授权未确认，不能生成资产。')
  }
  if (!options.spec || options.spec.kind !== 'frozen' || options.spec.approval.userStatus !== 'approved') {
    errors.push('资产扩展必须使用已确认并冻结的 character-spec-vN。')
  }
  if (!options.spec?.approvedAnchor.assetId || !options.anchorBlob) {
    errors.push('已确认原型缺少 approved_anchor，不能扩展资产。')
  }
  if (brief.style.id === 'legacy') {
    errors.push('旧版 IP 需要先补齐为完整 IP。')
  } else {
    const support = getFormSupport(brief.style.id, options.request.assetForm)
    if (support === 'unsupported') {
      errors.push(`风格 ${brief.style.id} 不支持资产形态 ${options.request.assetForm}，请改用 supported_forms。`)
    }
    if (support === 'conditional' && !options.conditionalConfirmed) {
      errors.push(`资产形态 ${options.request.assetForm} 属于条件支持，请先确认该风格能保持角色一致性。`)
    }
  }
  if (options.spec?.visualLock.styleId === 'legacy') {
    errors.push('旧版 IP 的设定表不能扩展资产；请先冻结新的完整 vN。')
  }
  if (isFullFigureForm(options.request.assetForm) && !options.request.lowerGarmentConfirmed) {
    errors.push('全身资产需要确认下装、袜子和鞋子：请补角色卡，或勾选“按角色卡中性补全”。')
  }
  if (!options.hasImageModel) {
    errors.push('还没有配置主生图模型。')
  }
  return errors
}

export function sanitizeAssetId(value: string): string {
  const slug = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
  return slug || `asset-${Date.now().toString(36)}`
}

export function assetFileName(assetId: string, specVersion: string, release: string): string {
  return `${sanitizeAssetId(assetId)}-${specVersion}-${release}.png`
}

export function uniqueAssetId(project: IpProject, base: string): string {
  const used = new Set<string>()
  for (const release of project.releases) {
    for (const assetId of release.assetIds) used.add(assetId)
  }
  const slug = sanitizeAssetId(base)
  if (!used.has(slug)) return slug
  let index = 2
  while (used.has(`${slug}-${index}`)) index += 1
  return `${slug}-${index}`
}

export function alphaRequiredForForm(form: IpAssetForm): boolean {
  return assetRequiresAlpha(form)
}

export function backgroundForForm(form: IpAssetForm, requested?: string): string {
  return requestedBackgroundForForm(form, requested)
}

export function nextAttempt(assets: IpAsset[], assetId: string): number {
  return assets.filter((asset) => asset.id === assetId).reduce((max, asset) => Math.max(max, asset.attempt), 0) + 1
}

export function canRetryAsset(asset: IpAsset): boolean {
  return asset.retryCount < IP_MAX_RETRIES
}

export function releaseStatusFromAssets(assets: IpAsset[], release: IpRelease): IpReleaseStatus {
  const sourceAssets = assets.filter(
    (asset) => asset.role === 'source_asset' && release.assetIds.includes(asset.id),
  )
  if (sourceAssets.length === 0) return 'draft'
  if (!sourceAssets.every((asset) => asset.qaStatus === 'pass')) return 'draft'
  if (release.previewAssetId) {
    const preview = assets.find((asset) => asset.id === release.previewAssetId)
    if (!preview || preview.qaStatus !== 'pass') return 'draft'
  }
  return 'qa_passed'
}

export function buildManifest(options: {
  project: IpProject
  spec: IpCharacterSpec
  release: IpRelease
  assets: IpAsset[]
}): IpDeliveryManifest {
  const { project, spec, release, assets } = options
  const releaseAssets = assets.filter((asset) => release.assetIds.includes(asset.id))
  return {
    schema_version: IP_SCHEMA_VERSION,
    delivery_id: `ip-${project.characterId}-${release.release}`,
    character_id: project.characterId,
    release: release.release,
    status: release.status,
    character_spec: `contracts/character-spec-${spec.versionLabel}.yaml`,
    acceptance_qa: `contracts/acceptance-qa-${release.release}.md`,
    rights_gate: {
      likeness_consent: project.brief.rights.likenessConsent,
      style_ledger_ref: 'references/style-asset-rights.yaml',
      style_reference_mode: project.brief.rights.styleReferenceMode,
    },
    assets: releaseAssets.map((asset) => ({
      id: asset.id,
      role: asset.role,
      file: asset.file,
      asset_form: asset.assetForm,
      source_spec: asset.sourceSpec,
      format: 'png',
      pixel_size: asset.pixelSize,
      alpha: {
        required: asset.alpha.required,
        actual: asset.alpha.actual,
      },
      background: asset.background,
      qa_status: asset.qaStatus,
      sha256: asset.sha256,
    })),
    user_acceptance: {
      status: release.acceptance.userStatus,
      accepted_at: release.acceptance.userStatus === 'accepted' ? release.acceptance.updatedAt : null,
      feedback: release.acceptance.feedback,
    },
  }
}

export function buildAcceptanceRecord(options: {
  project: IpProject
  spec: IpCharacterSpec
  release: IpRelease
  photos: IpPhoto[]
  assets: IpAsset[]
}): IpAcceptanceRecord {
  const { project, spec, release, photos, assets } = options
  const releaseAssets = assets.filter((asset) => release.assetIds.includes(asset.id))
  const photosOk =
    photos.length > 0 &&
    photos.every((photo) => photo.usable === 'usable') &&
    photos.some((photo) => photo.role === 'primary_identity')
  const gates = {
    consent: project.brief.rights.likenessConsent === 'confirmed' ? ('pass' as const) : ('pending' as const),
    photos: photosOk ? ('pass' as const) : ('pending' as const),
    styleRights:
      project.brief.rights.styleReferenceMode === 'text_spec_only' ? ('pass' as const) : ('pending' as const),
    spec:
      spec.kind === 'frozen' && spec.approval.userStatus === 'approved'
        ? ('pass' as const)
        : ('pending' as const),
  }
  const assetResults = releaseAssets.map((asset) => ({
    assetId: asset.id,
    result: (asset.qaStatus === 'pass' ? 'pass' : asset.qaStatus === 'fail' ? 'fail' : 'pending') as IpQaCheckResult,
    note: asset.qa.notes,
  }))
  const allAssetsPass = releaseAssets.length > 0 && releaseAssets.every((asset) => asset.qaStatus === 'pass')
  const gatesPass = Object.values(gates).every((value) => value === 'pass')
  return {
    ...release.acceptance,
    release: release.release,
    gates,
    assetResults,
    aiStatus: gatesPass && allAssetsPass ? 'pass' : 'pending',
    updatedAt: now(),
  }
}

export function buildGroupProfile(
  project: IpProject,
  assets: IpAsset[],
): GroupIpProfile | undefined {
  if (project.status === 'archived') return undefined
  const legacy = project.status === 'legacy' || project.brief.style.id === 'legacy'
  const spec = getActiveFrozenSpec(project)
  const anchorId = spec?.approvedAnchor.assetId
  const anchor = anchorId ? assets.find((asset) => asset.id === anchorId) : undefined
  if (!anchor?.blob) return undefined

  if (legacy && project.legacyDescription) {
    const description = project.legacyDescription
    return {
      id: project.id,
      name: description.name,
      brief: description.brief,
      appearance: description.appearance,
      outfit: description.outfit,
      colors: description.colors,
      personality: description.personality,
      styleNote: description.styleNote,
      sheetBlob: anchor.blob,
      anchorAssetId: anchor.id,
      specVersion: spec?.versionLabel ?? 'v1',
      styleId: 'legacy',
      updatedAt: Math.max(project.updatedAt, anchor.updatedAt),
      legacy: true,
      verified: false,
    }
  }

  if (!spec) return undefined
  const identity = spec.identityLock
  const visual = spec.visualLock
  const appearance = [
    identity.faceShape && `脸型：${identity.faceShape}`,
    identity.hair && `发型/发色：${identity.hair}`,
    identity.eyesAndGlasses && `眼睛/眼镜：${identity.eyesAndGlasses}`,
    identity.skinAndBlush && `肤色/腮红：${identity.skinAndBlush}`,
    identity.proportions && `比例：${identity.proportions}`,
  ]
    .filter(Boolean)
    .join('；')
  const outfit = [identity.outfit, identity.accessories.length > 0 ? identity.accessories.join('、') : '']
    .filter(Boolean)
    .join('；')
  return {
    id: project.id,
    name: project.name,
    brief: project.brief.creative.positioning || project.brief.creative.tone || project.name,
    appearance,
    outfit,
    colors: visual.palette.join('、'),
    personality: project.brief.creative.tone,
    styleNote: [
      visual.styleId === 'legacy' ? '旧版设定' : getIpStyle(visual.styleId).displayName,
      visual.lineMaterial,
    ]
      .filter(Boolean)
      .join(' · '),
    sheetBlob: anchor.blob,
    anchorAssetId: anchor.id,
    specVersion: spec.versionLabel,
    styleId: visual.styleId,
    updatedAt: Math.max(project.updatedAt, anchor.updatedAt, spec.updatedAt),
    legacy: false,
    verified: anchor.qaStatus === 'pass',
  }
}

export function createLegacyProject(
  character: IpLegacyCharacter,
  anchor: IpAsset,
): IpProject {
  const createdAt = character.createdAt || now()
  const description: IpLegacyDescription = {
    name: character.name,
    brief: character.brief,
    appearance: character.appearance,
    outfit: character.outfit,
    colors: character.colors,
    personality: character.personality,
    styleNote: character.styleNote,
  }
  const spec: IpCharacterSpec = {
    id: uid('ips_'),
    projectId: character.id,
    characterId: character.id,
    versionLabel: 'v1',
    identityVersion: 'v1',
    status: 'approved',
    kind: 'frozen',
    derivedFrom: {
      briefId: `legacy-${character.id}`,
      previousVersion: null,
      changeNote: '从旧版原创 IP 库迁移',
    },
    identityLock: {
      faceShape: character.appearance,
      ageImpression: '',
      hair: '',
      eyesAndGlasses: '',
      skinAndBlush: '',
      outfit: character.outfit,
      accessories: [],
      proportions: '',
    },
    visualLock: {
      styleId: 'legacy',
      styleVariant: 'legacy',
      palette: character.colors ? [character.colors] : [],
      lineMaterial: character.styleNote ?? '',
      background: '',
    },
    doNotChange: [character.appearance, character.outfit, character.colors].filter(Boolean),
    mutableFields: ['expression', 'pose', 'gesture', 'required_prop'],
    generationBaseline: {
      identityRefs: [],
      styleRefs: [],
      referenceMode: 'text_spec_only',
      prompt: '',
      negativePrompt: '',
      aspectRatio: '',
    },
    approvedAnchor: {
      assetId: anchor.id,
      file: anchor.file,
    },
    approval: { userStatus: 'approved', approvedAt: createdAt },
    createdAt,
    updatedAt: createdAt,
  }
  const brief = createInputBrief({ characterId: character.id, name: character.name })
  brief.status = 'draft'
  brief.rights.likenessConsent = 'pending'
  brief.style.id = 'legacy'
  const release: IpRelease = {
    id: uid('ipr_'),
    projectId: character.id,
    release: 'r1',
    specVersion: 'v1',
    status: 'draft',
    assetIds: [anchor.id],
    acceptance: createEmptyAcceptance('r1'),
    createdAt,
    updatedAt: createdAt,
  }
  return {
    id: character.id,
    characterId: character.id,
    name: character.name,
    status: 'legacy',
    brief,
    specs: [spec],
    releases: [release],
    activeSpecId: spec.id,
    currentReleaseId: release.id,
    legacySourceId: character.id,
    legacyDescription: description,
    createdAt,
    updatedAt: createdAt,
  }
}

export function createLegacyAnchor(character: IpLegacyCharacter): IpAsset | undefined {
  if (!character.sheetBlob) return undefined
  const createdAt = character.updatedAt || now()
  const file = `assets/legacy-sheet-${sanitizeAssetId(character.id)}-v1-r1.png`
  return {
    id: `${character.id}-legacy-anchor`,
    projectId: character.id,
    characterId: character.id,
    specVersion: 'v1',
    release: 'r1',
    role: 'source_asset',
    file,
    assetForm: 'avatar',
    variation: 'legacy_sheet',
    background: 'unknown',
    format: 'png',
    pixelSize: [0, 0],
    alpha: { required: false, actual: false },
    qaStatus: 'rework',
    qa: {
      anchor: 'pending',
      styleRules: 'pending',
      framing: 'pending',
      noText: 'pending',
      facts: 'pending',
      alpha: 'pending',
      notes: '旧版设定表迁移，未重新质检',
    },
    sha256: '',
    blob: character.sheetBlob,
    thumb: character.sheetBlob,
    prompt: '',
    negativePrompt: '',
    sourceSpec: 'v1',
    attempt: 1,
    retryCount: 0,
    notes: '旧版 IP 设定表，不是按新流程生成的 approved_anchor。',
    createdAt,
    updatedAt: createdAt,
  }
}

export function isAssetFileName(file: string): boolean {
  return IP_ASSET_FILENAME_RE.test(file)
}

export function sanitizeBrief(raw: unknown): IpInputBrief {
  const obj = isRecord(raw) ? raw : {}
  const characterId = slugifyCharacterId(pick(obj.characterId) || pick(obj.character_id) || 'ip')
  const styleId = pick(obj.style && (obj.style as Record<string, unknown>).id)
  const brief = createInputBrief({
    characterId,
    styleId: styleId === 'legacy' ? 'IP-01' : (styleId as IpStyleId) || 'IP-01',
  })
  const rights = isRecord(obj.rights) ? obj.rights : {}
  brief.briefId = pick(obj.briefId) || brief.briefId
  brief.status = obj.status === 'ready' ? 'ready' : 'draft'
  brief.outputRoot = pick(obj.outputRoot) || brief.outputRoot
  brief.rights = {
    likenessConsent: rights.likenessConsent === 'confirmed' ? 'confirmed' : 'pending',
    subjectAuthority:
      rights.subjectAuthority === 'authorized_third_party' || rights.subjectAuthority === 'minor_guardian'
        ? rights.subjectAuthority
        : 'self',
    thirdPartyOrMinorConsent:
      rights.thirdPartyOrMinorConsent === 'confirmed' || rights.thirdPartyOrMinorConsent === 'pending'
        ? rights.thirdPartyOrMinorConsent
        : 'not_applicable',
    intendedUse:
      rights.intendedUse === 'commercial' || rights.intendedUse === 'client_work' || rights.intendedUse === 'other'
        ? rights.intendedUse
        : 'personal',
    styleLedgerRef: pick(rights.styleLedgerRef) || 'references/style-asset-rights.yaml',
    styleReferenceMode: 'text_spec_only',
  }
  if (styleId === 'legacy') {
    brief.style.id = 'legacy'
    brief.rights.styleReferenceMode = 'text_spec_only'
  }
  const creative = isRecord(obj.creative) ? obj.creative : {}
  brief.creative = {
    mode: creative.mode === 'quick_avatar' ? 'quick_avatar' : 'reusable_ip',
    positioning: pick(creative.positioning),
    tone: pick(creative.tone),
    palette: stringList(creative.palette),
    preserve: stringList(creative.preserve),
    avoid: stringList(creative.avoid),
  }
  const scope = isRecord(obj.scope) ? obj.scope : {}
  const requested = Array.isArray(scope.requestedAssets) ? scope.requestedAssets : []
  brief.scope = {
    previewSheet: scope.previewSheet === true,
    requestedAssets: requested
      .filter(isRecord)
      .map((entry) => ({
        id: pick(entry.id) || uid('ipreq_'),
        assetForm: pick(entry.assetForm) as IpAssetForm,
        variation: pick(entry.variation),
        targetBackground: pick(entry.targetBackground),
        mutableField: (pick(entry.mutableField) || 'expression') as IpMutableField,
        requiredProp: pick(entry.requiredProp) || undefined,
        notes: pick(entry.notes) || undefined,
        lowerGarmentConfirmed: entry.lowerGarmentConfirmed === true,
        taskId: pick(entry.taskId) || undefined,
        attempt: typeof entry.attempt === 'number' ? entry.attempt : undefined,
      }))
      .filter((entry) => entry.assetForm),
  }
  return brief
}

export function sanitizePhoto(raw: unknown): IpPhoto | undefined {
  if (!isRecord(raw) || !isBlob(raw.blob)) return undefined
  const createdAt = typeof raw.createdAt === 'number' ? raw.createdAt : now()
  return {
    id: pick(raw.id) || uid('ipp_'),
    projectId: pick(raw.projectId),
    blob: raw.blob,
    thumb: isBlob(raw.thumb) ? raw.thumb : raw.blob,
    mime: pick(raw.mime) || raw.blob.type || 'image/png',
    width: typeof raw.width === 'number' ? raw.width : 0,
    height: typeof raw.height === 'number' ? raw.height : 0,
    role: raw.role === 'optional_feature_check' ? 'optional_feature_check' : 'primary_identity',
    usable: raw.usable === 'usable' || raw.usable === 'unusable' ? raw.usable : 'pending',
    notes: pick(raw.notes),
    sourceRef: pick(raw.sourceRef),
    createdAt,
    updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : createdAt,
  }
}

export function sanitizeAsset(raw: unknown): IpAsset | undefined {
  if (!isRecord(raw) || !isBlob(raw.blob)) return undefined
  const createdAt = typeof raw.createdAt === 'number' ? raw.createdAt : now()
  const alpha = isRecord(raw.alpha) ? raw.alpha : {}
  const qa = isRecord(raw.qa) ? raw.qa : {}
  const qaValue = (value: unknown): IpQaCheckResult =>
    value === 'pass' || value === 'fail' ? value : 'pending'
  return {
    id: pick(raw.id) || uid('ipa_'),
    projectId: pick(raw.projectId),
    characterId: pick(raw.characterId),
    specVersion: pick(raw.specVersion) || 'v1',
    release: pick(raw.release) || 'r1',
    role: raw.role === 'preview' ? 'preview' : 'source_asset',
    file: pick(raw.file),
    assetForm: pick(raw.assetForm) as IpAsset['assetForm'],
    variation: pick(raw.variation),
    mutableField: pick(raw.mutableField) as IpMutableField,
    background: pick(raw.background),
    format: 'png',
    pixelSize: Array.isArray(raw.pixelSize)
      ? [Number(raw.pixelSize[0]) || 0, Number(raw.pixelSize[1]) || 0]
      : [0, 0],
    alpha: {
      required: alpha.required === true,
      actual: alpha.actual === true,
    },
    qaStatus:
      raw.qaStatus === 'pass' || raw.qaStatus === 'fail' || raw.qaStatus === 'rework'
        ? raw.qaStatus
        : 'pending',
    qa: {
      anchor: qaValue(qa.anchor),
      styleRules: qaValue(qa.styleRules),
      framing: qaValue(qa.framing),
      noText: qaValue(qa.noText),
      facts: qaValue(qa.facts),
      alpha: qaValue(qa.alpha),
      notes: pick(qa.notes),
    },
    sha256: pick(raw.sha256),
    blob: raw.blob,
    thumb: isBlob(raw.thumb) ? raw.thumb : raw.blob,
    prompt: pick(raw.prompt),
    negativePrompt: pick(raw.negativePrompt),
    sourceSpec: pick(raw.sourceSpec) || 'v1',
    taskId: pick(raw.taskId) || undefined,
    retryTaskId: pick(raw.retryTaskId) || undefined,
    requestId: pick(raw.requestId) || undefined,
    attempt: typeof raw.attempt === 'number' ? raw.attempt : 1,
    retryCount: typeof raw.retryCount === 'number' ? raw.retryCount : 0,
    notes: pick(raw.notes) || undefined,
    createdAt,
    updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : createdAt,
    supersededBy: pick(raw.supersededBy) || undefined,
  }
}

export function sanitizeSpec(raw: unknown): IpCharacterSpec | undefined {
  if (!isRecord(raw)) return undefined
  const versionLabel = pick(raw.versionLabel) || pick(raw.identityVersion)
  if (!versionLabel) return undefined
  const identity = isRecord(raw.identityLock) ? raw.identityLock : {}
  const visual = isRecord(raw.visualLock) ? raw.visualLock : {}
  const baseline = isRecord(raw.generationBaseline) ? raw.generationBaseline : {}
  const derived = isRecord(raw.derivedFrom) ? raw.derivedFrom : {}
  const anchor = isRecord(raw.approvedAnchor) ? raw.approvedAnchor : {}
  const approval = isRecord(raw.approval) ? raw.approval : {}
  const createdAt = typeof raw.createdAt === 'number' ? raw.createdAt : now()
  const styleId = pick(visual.styleId)
  return {
    id: pick(raw.id) || uid('ips_'),
    projectId: pick(raw.projectId),
    characterId: pick(raw.characterId),
    versionLabel,
    identityVersion: pick(raw.identityVersion) || versionLabel,
    status: raw.status === 'approved' || raw.status === 'superseded' ? raw.status : 'draft',
    kind: raw.kind === 'frozen' ? 'frozen' : 'draft',
    derivedFrom: {
      briefId: pick(derived.briefId),
      previousVersion: pick(derived.previousVersion) || null,
      changeNote: pick(derived.changeNote),
    },
    identityLock: {
      faceShape: pick(identity.faceShape),
      ageImpression: pick(identity.ageImpression),
      hair: pick(identity.hair),
      eyesAndGlasses: pick(identity.eyesAndGlasses),
      skinAndBlush: pick(identity.skinAndBlush),
      outfit: pick(identity.outfit),
      accessories: stringList(identity.accessories),
      proportions: pick(identity.proportions),
    },
    visualLock: {
      styleId: (styleId === 'legacy' ? 'legacy' : styleId) as IpStyleId | 'legacy',
      styleVariant: pick(visual.styleVariant) || 'default',
      palette: stringList(visual.palette),
      lineMaterial: pick(visual.lineMaterial),
      background: pick(visual.background),
    },
    doNotChange: stringList(raw.doNotChange),
    mutableFields: Array.isArray(raw.mutableFields)
      ? (raw.mutableFields.filter((field): field is IpMutableField =>
          field === 'expression' || field === 'pose' || field === 'gesture' || field === 'required_prop',
        ) as IpMutableField[])
      : ['expression', 'pose', 'gesture', 'required_prop'],
    generationBaseline: {
      identityRefs: stringList(baseline.identityRefs),
      styleRefs: stringList(baseline.styleRefs),
      referenceMode: baseline.referenceMode === 'cleared' ? 'cleared' : 'text_spec_only',
      prompt: pick(baseline.prompt),
      negativePrompt: pick(baseline.negativePrompt),
      aspectRatio: pick(baseline.aspectRatio),
    },
    approvedAnchor: {
      assetId: pick(anchor.assetId) || null,
      file: pick(anchor.file) || null,
    },
    approval: {
      userStatus: approval.userStatus === 'approved' ? 'approved' : 'pending',
      approvedAt: typeof approval.approvedAt === 'number' ? approval.approvedAt : null,
    },
    candidateTaskId: pick(raw.candidateTaskId) || undefined,
    candidateImageIds: stringList(raw.candidateImageIds),
    candidateAssetId: pick(raw.candidateAssetId) || undefined,
    createdAt,
    updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : createdAt,
  }
}

export function sanitizeRelease(raw: unknown): IpRelease | undefined {
  if (!isRecord(raw)) return undefined
  const release = pick(raw.release)
  if (!release) return undefined
  const acceptance = isRecord(raw.acceptance) ? raw.acceptance : {}
  const gates = isRecord(acceptance.gates) ? acceptance.gates : {}
  const gate = (value: unknown): IpQaCheckResult =>
    value === 'pass' || value === 'fail' ? value : 'pending'
  const createdAt = typeof raw.createdAt === 'number' ? raw.createdAt : now()
  return {
    id: pick(raw.id) || uid('ipr_'),
    projectId: pick(raw.projectId),
    release,
    specVersion: pick(raw.specVersion) || 'v1',
    status:
      raw.status === 'qa_passed' || raw.status === 'accepted' || raw.status === 'superseded'
        ? raw.status
        : 'draft',
    assetIds: stringList(raw.assetIds),
    previewAssetId: pick(raw.previewAssetId) || undefined,
    acceptance: {
      release,
      gates: {
        consent: gate(gates.consent),
        photos: gate(gates.photos),
        styleRights: gate(gates.styleRights),
        spec: gate(gates.spec),
      },
      assetResults: Array.isArray(acceptance.assetResults)
        ? acceptance.assetResults.filter(isRecord).map((entry) => ({
            assetId: pick(entry.assetId),
            result: gate(entry.result),
            note: pick(entry.note) || undefined,
          }))
        : [],
      fixes: Array.isArray(acceptance.fixes)
        ? acceptance.fixes.filter(isRecord).map((entry) => ({
            assetId: pick(entry.assetId),
            failedItem: pick(entry.failedItem),
            allowedChange: pick(entry.allowedChange),
            retryCount: typeof entry.retryCount === 'number' ? entry.retryCount : 0,
            result: gate(entry.result),
          }))
        : [],
      aiStatus:
        acceptance.aiStatus === 'pass' || acceptance.aiStatus === 'rework' ? acceptance.aiStatus : 'pending',
      userStatus:
        acceptance.userStatus === 'accepted' || acceptance.userStatus === 'rework'
          ? acceptance.userStatus
          : 'pending',
      feedback: pick(acceptance.feedback),
      updatedAt: typeof acceptance.updatedAt === 'number' ? acceptance.updatedAt : createdAt,
    },
    createdAt,
    updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : createdAt,
  }
}

export function sanitizeProject(raw: unknown): IpProject | undefined {
  if (!isRecord(raw)) return undefined
  const characterId = slugifyCharacterId(pick(raw.characterId) || pick(raw.id) || 'ip')
  const id = pick(raw.id) || `ip_${characterId}`
  const brief = sanitizeBrief(isRecord(raw.brief) ? { ...raw.brief, characterId } : { characterId })
  const specs = Array.isArray(raw.specs)
    ? raw.specs.map(sanitizeSpec).filter((spec): spec is IpCharacterSpec => !!spec)
    : []
  const releases = Array.isArray(raw.releases)
    ? raw.releases.map(sanitizeRelease).filter((release): release is IpRelease => !!release)
    : []
  const createdAt = typeof raw.createdAt === 'number' ? raw.createdAt : now()
  const legacyDescription = isRecord(raw.legacyDescription)
    ? {
        name: pick(raw.legacyDescription.name),
        brief: pick(raw.legacyDescription.brief),
        appearance: pick(raw.legacyDescription.appearance),
        outfit: pick(raw.legacyDescription.outfit),
        colors: pick(raw.legacyDescription.colors),
        personality: pick(raw.legacyDescription.personality),
        styleNote: pick(raw.legacyDescription.styleNote) || undefined,
      }
    : undefined
  return {
    id,
    characterId,
    name: pick(raw.name) || '未命名 IP',
    status:
      raw.status === 'legacy' || raw.status === 'archived' ? raw.status : 'active',
    brief,
    specs,
    releases,
    activeSpecId: pick(raw.activeSpecId) || undefined,
    currentDraftId: pick(raw.currentDraftId) || undefined,
    currentReleaseId: pick(raw.currentReleaseId) || undefined,
    legacySourceId: pick(raw.legacySourceId) || undefined,
    legacyDescription,
    createdAt,
    updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : createdAt,
  }
}
