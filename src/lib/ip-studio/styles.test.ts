import { describe, expect, it } from 'vitest'
import {
  getFormSupport,
  getIpStyle,
  getStyleRights,
  IP_STYLES,
  styleCapabilities,
  styleDefaultBackground,
  styleReferenceMode,
  styleSupportedForms,
} from './styles'

describe('IP 风格规范', () => {
  it('包含上游六种风格和完整规则', () => {
    expect(IP_STYLES.map((style) => style.id)).toEqual([
      'IP-01',
      'IP-02',
      'IP-03',
      'IP-04',
      'IP-05',
      'IP-06',
    ])
    for (const style of IP_STYLES) {
      expect(style.displayName).not.toBe('')
      expect(style.renderRules.length).toBeGreaterThan(0)
      expect(style.negativeRules.length).toBeGreaterThan(0)
      expect(style.qa.length).toBeGreaterThan(0)
      expect(style.referenceGroup).toMatch(/^IP-/)
    }
  })

  it('能力路由与上游一致', () => {
    expect(getFormSupport('IP-01', 'full_body')).toBe('unsupported')
    expect(getFormSupport('IP-02', 'full_body')).toBe('conditional')
    expect(getFormSupport('IP-02', 'cover_card')).toBe('supported')
    expect(getFormSupport('IP-04', 'scene_card')).toBe('unsupported')
    expect(getFormSupport('IP-06', 'full_body')).toBe('conditional')
    expect(styleCapabilities('IP-05').defaultPrototype).toBe('scene_card')
    expect(styleSupportedForms('IP-04').supported).toContain('outfit_variant')
  })

  it('未清权的内置参考图只允许文字规范', () => {
    for (const style of IP_STYLES) {
      expect(getStyleRights(style.id).status).toBe('pending_clearance')
      expect(styleReferenceMode(style.id)).toBe('text_spec_only')
    }
  })

  it('默认背景和风格匹配', () => {
    expect(styleDefaultBackground('IP-01')).toBe('white_or_transparent')
    expect(styleDefaultBackground('IP-04')).toBe('transparent_or_clean_solid')
    expect(getIpStyle('IP-06').defaults.aspectRatio).toBe('1:1')
  })
})
