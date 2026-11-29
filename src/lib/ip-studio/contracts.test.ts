import { describe, expect, it } from 'vitest'
import {
  assetFileName,
  buildAssetGate,
  buildBriefGate,
  buildGroupProfile,
  buildManifest,
  buildPrototypeGate,
  createDraftSpec,
  createInputBrief,
  createLegacyAnchor,
  createLegacyProject,
  createRelease,
  deriveDraftFromFrozen,
  freezeDraft,
  nextDraftVersion,
  nextFrozenVersion,
  nextReleaseVersion,
  sanitizeProject,
  specLocksChanged,
} from './contracts'
import type { IpAsset, IpCharacterSpec, IpPhoto, IpProject } from './types'

function photo(usable: IpPhoto['usable'] = 'usable'): IpPhoto {
  return {
    id: 'photo-1',
    projectId: 'ip_1',
    blob: new Blob(['x'], { type: 'image/png' }),
    thumb: new Blob(['x'], { type: 'image/png' }),
    mime: 'image/png',
    width: 1024,
    height: 1024,
    role: 'primary_identity',
    usable,
    notes: '',
    sourceRef: '',
    createdAt: 1,
    updatedAt: 1,
  }
}

function setup(styleId: 'IP-01' | 'IP-02' | 'IP-04' = 'IP-04') {
  const brief = createInputBrief({ characterId: 'xiaoman', styleId })
  brief.status = 'ready'
  brief.rights.likenessConsent = 'confirmed'
  const draft = createDraftSpec({
    projectId: 'ip_1',
    characterId: 'xiaoman',
    briefId: brief.briefId,
    styleId,
    versionLabel: 'd1',
  })
  const project: IpProject = {
    id: 'ip_1',
    characterId: 'xiaoman',
    name: '小满',
    status: 'active',
    brief,
    specs: [draft],
    releases: [],
    currentDraftId: draft.id,
    createdAt: 1,
    updatedAt: 1,
  }
  return { brief, draft, project }
}

function asset(overrides: Partial<IpAsset> = {}): IpAsset {
  return {
    id: 'prototype',
    projectId: 'ip_1',
    characterId: 'xiaoman',
    specVersion: 'v1',
    release: 'r1',
    role: 'source_asset',
    file: 'assets/prototype-v1-r1.png',
    assetForm: 'full_body',
    variation: 'neutral',
    background: 'transparent',
    format: 'png',
    pixelSize: [1080, 1350],
    alpha: { required: false, actual: true },
    qaStatus: 'pass',
    qa: {
      anchor: 'pass',
      styleRules: 'pass',
      framing: 'pass',
      noText: 'pass',
      facts: 'pass',
      alpha: 'pass',
      notes: '',
    },
    sha256: 'hash',
    blob: new Blob(['x'], { type: 'image/png' }),
    thumb: new Blob(['x'], { type: 'image/png' }),
    prompt: '',
    negativePrompt: '',
    sourceSpec: 'v1',
    attempt: 1,
    retryCount: 0,
    createdAt: 1,
    updatedAt: 1,
    ...overrides,
  }
}

describe('IP 契约与版本', () => {
  it('版本号按类型递增，不混用 d/v/r', () => {
    expect(nextDraftVersion({ specs: [] })).toBe('d1')
    expect(nextFrozenVersion({ specs: [] })).toBe('v1')
    expect(nextReleaseVersion({ releases: [] })).toBe('r1')
    const specs: IpCharacterSpec[] = [
      createDraftSpec({ projectId: 'p', characterId: 'c', briefId: 'b', styleId: 'IP-01', versionLabel: 'd3' }),
      createDraftSpec({ projectId: 'p', characterId: 'c', briefId: 'b', styleId: 'IP-01', versionLabel: 'v2' }),
    ]
    expect(nextDraftVersion({ specs })).toBe('d4')
    expect(nextFrozenVersion({ specs })).toBe('v3')
    expect(nextReleaseVersion({ releases: [{ release: 'r4' } as never] })).toBe('r5')
  })

  it('草案冻结为 vN，并指向 approved_anchor', () => {
    const { project, draft } = setup()
    const anchor = asset({ id: 'prototype', file: 'assets/prototype-v1-r1.png' })
    const frozen = freezeDraft(project, draft, anchor)
    expect(frozen.versionLabel).toBe('v1')
    expect(frozen.kind).toBe('frozen')
    expect(frozen.status).toBe('approved')
    expect(frozen.approval.userStatus).toBe('approved')
    expect(frozen.approvedAnchor).toEqual({ assetId: 'prototype', file: 'assets/prototype-v1-r1.png' })
    expect(project.specs[0]).toBe(draft)
  })

  it('从 vN 派生 d(N+1)，不修改原 vN', () => {
    const { project, draft } = setup()
    const frozen = freezeDraft(project, draft, { id: 'prototype', file: 'assets/prototype-v1-r1.png' })
    const withFrozen = { ...project, specs: [draft, frozen], activeSpecId: frozen.id }
    const next = deriveDraftFromFrozen(withFrozen, frozen, '头发不对')
    expect(next.versionLabel).toBe('d2')
    expect(next.derivedFrom.previousVersion).toBe('v1')
    expect(next.derivedFrom.changeNote).toBe('头发不对')
    expect(next.identityLock).toEqual(frozen.identityLock)
    expect(specLocksChanged(next, frozen)).toBe(false)
    next.identityLock.hair = '短发'
    expect(specLocksChanged(next, frozen)).toBe(true)
  })

  it('简报门禁阻止未授权、照片不可用和未完成简报', () => {
    const { brief } = setup()
    brief.status = 'draft'
    brief.rights.likenessConsent = 'pending'
    const errors = buildBriefGate(brief, [photo('pending')])
    expect(errors.join('\n')).toContain('肖像授权')
    expect(errors.join('\n')).toContain('主身份照片')
    expect(errors.join('\n')).toContain('status 为 ready')
  })

  it('原型门禁要求照片、草稿、模型和风格能力', () => {
    const { project, draft } = setup()
    const errors = buildPrototypeGate({
      project,
      photos: [photo()],
      spec: draft,
      hasImageModel: true,
    })
    expect(errors).toEqual([])
    expect(
      buildPrototypeGate({ project, photos: [], spec: draft, hasImageModel: false }).join('\n'),
    ).toContain('主身份照片')
  })

  it('资产门禁处理支持/条件支持/不支持与全身补全', () => {
    const { project, draft } = setup('IP-01')
    const frozen = freezeDraft(project, draft, { id: 'prototype', file: 'assets/prototype-v1-r1.png' })
    const anchor = asset({ id: 'prototype', file: frozen.approvedAnchor.file ?? '' })
    const base = {
      project,
      spec: frozen,
      conditionalConfirmed: false,
      hasImageModel: true,
      anchorBlob: anchor.blob,
    }
    expect(
      buildAssetGate({
        ...base,
        request: { assetForm: 'full_body', lowerGarmentConfirmed: true },
      }).join('\n'),
    ).toContain('不支持资产形态')

    const ip02 = setup('IP-02')
    const ip02Frozen = freezeDraft(ip02.project, ip02.draft, { id: 'prototype', file: 'assets/x-v1-r1.png' })
    const conditionalErrors = buildAssetGate({
      ...base,
      project: ip02.project,
      spec: ip02Frozen,
      request: { assetForm: 'full_body', lowerGarmentConfirmed: true },
    })
    expect(conditionalErrors.join('\n')).toContain('条件支持')
    expect(
      buildAssetGate({
        ...base,
        project: ip02.project,
        spec: ip02Frozen,
        conditionalConfirmed: true,
        request: { assetForm: 'full_body', lowerGarmentConfirmed: false },
      }).join('\n'),
    ).toContain('下装、袜子和鞋子')
  })

  it('生成 manifest 记录实际尺寸、alpha 和哈希', () => {
    const { project, draft } = setup()
    const frozen = freezeDraft(project, draft, { id: 'prototype', file: 'assets/prototype-v1-r1.png' })
    const release = createRelease({ ...project, releases: [] }, frozen)
    const assets = [asset({ id: 'prototype' }), asset({ id: 'happy-wave' })]
    const withRelease = {
      ...release,
      assetIds: ['prototype', 'happy-wave'],
      status: 'qa_passed' as const,
    }
    const manifest = buildManifest({
      project,
      spec: frozen,
      release: withRelease,
      assets,
    })
    expect(manifest.schema_version).toBe('1.0')
    expect(manifest.character_spec).toBe('contracts/character-spec-v1.yaml')
    expect(manifest.acceptance_qa).toBe('contracts/acceptance-qa-r1.md')
    expect(manifest.assets).toHaveLength(2)
    expect(manifest.assets[0].pixel_size).toEqual([1080, 1350])
    expect(manifest.assets[0].alpha).toEqual({ required: false, actual: true })
    expect(manifest.assets[0].sha256).toBe('hash')
  })

  it('组图投影优先使用 approved_anchor，而不是原始照片', () => {
    const { project, draft } = setup()
    const frozen = freezeDraft(project, draft, { id: 'prototype', file: 'assets/prototype-v1-r1.png' })
    frozen.identityLock = {
      ...frozen.identityLock,
      faceShape: '圆脸',
      hair: '齐肩黑发',
      outfit: '卡其围裙',
    }
    const anchor = asset({ id: 'prototype', blob: new Blob(['anchor']) })
    const withFrozen = { ...project, specs: [draft, frozen], activeSpecId: frozen.id }
    const profile = buildGroupProfile(withFrozen, [anchor])
    expect(profile?.sheetBlob).toBe(anchor.blob)
    expect(profile?.appearance).toContain('圆脸')
    expect(profile?.outfit).toContain('卡其围裙')
    expect(profile?.specVersion).toBe('v1')
    expect(profile?.legacy).toBe(false)
  })

  it('旧版 IP 迁移保留 id 并生成可用的组图锚点', () => {
    const character = {
      id: 'old-ip',
      name: '旧角色',
      brief: '旧身份',
      appearance: '旧外观',
      outfit: '旧服装',
      colors: '旧配色',
      personality: '旧性格',
      styleNote: '旧画风',
      sheetBlob: new Blob(['sheet']),
      status: 'ready' as const,
      createdAt: 10,
      updatedAt: 20,
    }
    const anchor = createLegacyAnchor(character)
    expect(anchor).toBeDefined()
    const migrated = createLegacyProject(character, anchor!)
    expect(migrated.id).toBe('old-ip')
    expect(migrated.status).toBe('legacy')
    expect(migrated.legacyDescription?.outfit).toBe('旧服装')
    const profile = buildGroupProfile(migrated, [anchor!])
    expect(profile?.id).toBe('old-ip')
    expect(profile?.legacy).toBe(true)
    expect(profile?.sheetBlob).toBe(character.sheetBlob)
  })

  it('资产文件名遵循 <id>-vN-rN.png', () => {
    expect(assetFileName('Happy Wave', 'v1', 'r2')).toBe('happy-wave-v1-r2.png')
  })

  it('项目 sanitize 丢弃损坏的 spec/release 但保留项目', () => {
    const { project } = setup()
    const restored = sanitizeProject({
      ...project,
      specs: [project.specs[0], { broken: true }],
      releases: [{ release: 'r1', assetIds: ['a'] }],
    })
    expect(restored?.id).toBe('ip_1')
    expect(restored?.specs).toHaveLength(1)
    expect(restored?.releases).toHaveLength(1)
  })
})
