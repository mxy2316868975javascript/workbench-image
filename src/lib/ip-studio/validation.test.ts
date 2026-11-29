import { describe, expect, it } from 'vitest'
import { validateIpDelivery } from './validation'
import type { IpDeliveryManifest, IpDeliveryFileFacts } from './types'

function manifest(overrides: Partial<IpDeliveryManifest> = {}): IpDeliveryManifest {
  return {
    schema_version: '1.0',
    delivery_id: 'ip-xiaoman-r1',
    character_id: 'xiaoman',
    release: 'r1',
    status: 'qa_passed',
    character_spec: 'contracts/character-spec-v1.yaml',
    acceptance_qa: 'contracts/acceptance-qa-r1.md',
    rights_gate: {
      likeness_consent: 'confirmed',
      style_ledger_ref: 'references/style-asset-rights.yaml',
      style_reference_mode: 'text_spec_only',
    },
    assets: [
      {
        id: 'prototype',
        role: 'source_asset',
        file: 'assets/prototype-v1-r1.png',
        asset_form: 'full_body',
        source_spec: 'v1',
        format: 'png',
        pixel_size: [1080, 1350],
        alpha: { required: false, actual: true },
        background: 'transparent',
        qa_status: 'pass',
        sha256: 'abc',
      },
    ],
    user_acceptance: { status: 'accepted', accepted_at: 1, feedback: '' },
    ...overrides,
  }
}

function fileFacts(overrides: Partial<IpDeliveryFileFacts> = {}): IpDeliveryFileFacts {
  return {
    exists: true,
    format: 'PNG',
    pixelSize: [1080, 1350],
    hasAlpha: true,
    sha256: 'abc',
    ...overrides,
  }
}

function input(overrides: Partial<Parameters<typeof validateIpDelivery>[0]> = {}) {
  return {
    manifest: manifest(),
    ready: true,
    files: { 'assets/prototype-v1-r1.png': fileFacts() },
    characterSpecExists: true,
    acceptanceQaExists: true,
    ...overrides,
  }
}

describe('交付校验器', () => {
  it('完整交付包通过 ready 校验', () => {
    expect(validateIpDelivery(input())).toEqual({ errors: [], warnings: [] })
  })

  it('schema、状态和 ready 门槛', () => {
    const result = validateIpDelivery(
      input({ manifest: manifest({ schema_version: '2.0' as never, status: 'draft' }) }),
    )
    expect(result.errors.join('\n')).toContain("schema_version must be '1.0'")
    expect(result.errors.join('\n')).toContain('--ready requires delivery status')
  })

  it('契约路径缺失或越界', () => {
    const missing = validateIpDelivery(input({ characterSpecExists: false }))
    expect(missing.errors.join('\n')).toContain('does not exist')
    const escape = validateIpDelivery(
      input({ manifest: manifest({ character_spec: '../outside.yaml' }) }),
    )
    expect(escape.errors.join('\n')).toContain('escapes delivery root')
  })

  it('重复 id、非 source 资产和文件不存在', () => {
    const result = validateIpDelivery(
      input({
        manifest: manifest({
          assets: [
            manifest().assets[0],
            { ...manifest().assets[0], file: 'assets/missing-v1-r1.png' },
          ],
        }),
      }),
    )
    expect(result.errors.join('\n')).toContain('Duplicate asset id')
    expect(result.errors.join('\n')).toContain('does not exist')
  })

  it('文件名必须带 -vN-rN.png', () => {
    const result = validateIpDelivery(
      input({
        manifest: manifest({
          assets: [{ ...manifest().assets[0], file: 'assets/prototype.png' }],
        }),
        files: { 'assets/prototype.png': fileFacts() },
      }),
    )
    expect(result.errors.join('\n')).toContain('-v<N>-r<N>.png')
  })

  it('实际尺寸、格式和 alpha 必须与 manifest 一致', () => {
    const result = validateIpDelivery(
      input({
        manifest: manifest({
          assets: [
            {
              ...manifest().assets[0],
              format: 'png',
              pixel_size: [1024, 1024],
              alpha: { required: true, actual: false },
            },
          ],
        }),
        files: { 'assets/prototype-v1-r1.png': fileFacts({ hasAlpha: false }) },
      }),
    )
    const text = result.errors.join('\n')
    expect(text).toContain('pixel_size')
    expect(text).toContain('requires real transparent pixels')
  })

  it('ready 要求 source asset QA pass 且有哈希', () => {
    const result = validateIpDelivery(
      input({
        manifest: manifest({
          assets: [{ ...manifest().assets[0], qa_status: 'rework', sha256: '' }],
        }),
        files: { 'assets/prototype-v1-r1.png': fileFacts({ sha256: 'abc' }) },
      }),
    )
    const text = result.errors.join('\n')
    expect(text).toContain('has not passed QA')
    expect(text).toContain('sha256 is required')
  })

  it('哈希不匹配、预览不能替代源资产、授权未确认', () => {
    const result = validateIpDelivery(
      input({
        manifest: manifest({
          rights_gate: { ...manifest().rights_gate, likeness_consent: 'pending' },
          assets: [
            {
              ...manifest().assets[0],
              role: 'preview',
              qa_status: 'pass',
            },
          ],
        }),
      }),
    )
    const text = result.errors.join('\n')
    expect(text).toContain('At least one source_asset')
    expect(text).toContain('likeness_consent to be confirmed')
  })

  it('非 ready 时空白哈希只给警告', () => {
    const result = validateIpDelivery(
      input({
        ready: false,
        manifest: manifest({
          status: 'draft',
          assets: [{ ...manifest().assets[0], sha256: '' }],
        }),
      }),
    )
    expect(result.errors).toEqual([])
    expect(result.warnings.join('\n')).toContain('sha256 is empty')
  })
})
