import { describe, expect, it } from 'vitest'
import {
  buildAcceptanceQaMarkdown,
  buildCharacterSpecYaml,
  buildDeliveryZip,
  buildInputBriefYaml,
  buildManifestJson,
  buildManifestForProject,
  toYaml,
} from './export'
import { createDraftSpec, createInputBrief, createRelease, freezeDraft } from './contracts'
import type { IpAsset, IpPhoto, IpProject } from './types'

function photo(): IpPhoto {
  return {
    id: 'identity-01',
    projectId: 'ip_1',
    blob: new Blob(['photo'], { type: 'image/png' }),
    thumb: new Blob(['thumb'], { type: 'image/png' }),
    mime: 'image/png',
    width: 1024,
    height: 1024,
    role: 'primary_identity',
    usable: 'usable',
    notes: '',
    sourceRef: '',
    createdAt: 1,
    updatedAt: 1,
  }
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
    sha256: 'abc',
    blob: new Blob(['png'], { type: 'image/png' }),
    thumb: new Blob(['png'], { type: 'image/png' }),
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

function setup() {
  const brief = createInputBrief({ characterId: 'xiaoman', styleId: 'IP-04' })
  brief.status = 'ready'
  brief.rights.likenessConsent = 'confirmed'
  const draft = createDraftSpec({
    projectId: 'ip_1',
    characterId: 'xiaoman',
    briefId: brief.briefId,
    styleId: 'IP-04',
    versionLabel: 'd1',
  })
  draft.identityLock.faceShape = '圆脸'
  draft.visualLock.palette = ['焦糖橙', '墨绿']
  const anchor = asset()
  const frozen = freezeDraft(
    { specs: [draft] } as IpProject,
    draft,
    anchor,
  )
  const project: IpProject = {
    id: 'ip_1',
    characterId: 'xiaoman',
    name: '小满',
    status: 'active',
    brief,
    specs: [draft, frozen],
    releases: [],
    activeSpecId: frozen.id,
    currentDraftId: draft.id,
    createdAt: 1,
    updatedAt: 1,
  }
  const release = { ...createRelease({ ...project, releases: [] }, frozen), assetIds: ['prototype'], status: 'qa_passed' as const }
  project.releases = [release]
  project.currentReleaseId = release.id
  return { brief, draft, frozen, project, release, anchor }
}

describe('契约导出', () => {
  it('YAML emitter 支持对象、数组、空数组和特殊字符', () => {
    const yaml = toYaml({
      name: '小满: "测试"',
      values: ['a', 'b'],
      empty: [],
      nested: { ok: true, none: null },
    })
    expect(yaml).toContain('name: "小满: \\"测试\\""')
    expect(yaml).toContain('- "a"')
    expect(yaml).toContain('empty: []')
    expect(yaml).toContain('ok: true')
  })

  it('input-brief 使用上游字段名', () => {
    const { project } = setup()
    const yaml = buildInputBriefYaml(project, [photo()])
    expect(yaml).toContain('schema_version: "1.0"')
    expect(yaml).toContain('likeness_consent: "confirmed"')
    expect(yaml).toContain('style_reference_mode: "text_spec_only"')
    expect(yaml).toContain('primary_identity')
    expect(yaml).toContain('requested_assets')
  })

  it('character-spec 包含人物锁、版本和 approved_anchor', () => {
    const { frozen } = setup()
    const yaml = buildCharacterSpecYaml(frozen)
    expect(yaml).toContain('identity_version: "v1"')
    expect(yaml).toContain('identity_lock')
    expect(yaml).toContain('visual_lock')
    expect(yaml).toContain('approved_anchor')
    expect(yaml).toContain('asset_id: "prototype"')
    expect(yaml).toContain('reference_mode: "text_spec_only"')
  })

  it('manifest 和验收记录可生成', () => {
    const { project, frozen, release, anchor } = setup()
    const manifest = buildManifestForProject({
      project,
      spec: frozen,
      release,
      assets: [anchor],
    })
    expect(manifest.delivery_id).toBe('ip-xiaoman-r1')
    expect(JSON.parse(buildManifestJson(manifest)).assets).toHaveLength(1)
    const markdown = buildAcceptanceQaMarkdown({
      project,
      spec: frozen,
      release,
      photos: [photo()],
      assets: [anchor],
    })
    expect(markdown).toContain('## 发布前门槛')
    expect(markdown).toContain('## 逐项资产质检')
    expect(markdown).toContain('| prototype | pass |')
  })

  it('交付 ZIP 包含 contracts 和 assets，默认不含原图', async () => {
    const { project, frozen, release, anchor } = setup()
    const result = await buildDeliveryZip({
      project,
      spec: frozen,
      release,
      assets: [anchor],
      photos: [photo()],
    })
    expect(result.filename).toBe('ip-xiaoman-r1.zip')
    expect(result.blob.size).toBeGreaterThan(100)
    expect(result.warnings.join('\n')).toContain('不包含原始照片')
    const bytes = new Uint8Array(await result.blob.arrayBuffer())
    expect(String.fromCharCode(bytes[0], bytes[1])).toBe('PK')
  })

  it('完整备份包含 input-brief 和照片目录', async () => {
    const { project, frozen, release, anchor } = setup()
    const result = await buildDeliveryZip({
      project,
      spec: frozen,
      release,
      assets: [anchor],
      photos: [photo()],
      includePrivateBrief: true,
    })
    const bytes = new Uint8Array(await result.blob.arrayBuffer())
    const text = new TextDecoder().decode(bytes)
    expect(text).toContain('contracts/input-brief.yaml')
    expect(text).toContain('_private/photos/photo-1.png')
  })
})
