import { describe, expect, it } from 'vitest'
import {
  buildAssetPrompt,
  buildInputRoleBlock,
  buildPrototypePrompt,
} from './prompts'
import { createDraftSpec, createInputBrief } from './contracts'
import type { IpAssetRequest, IpPhoto } from './types'

function photo(role: IpPhoto['role'], notes = ''): IpPhoto {
  return {
    id: `photo-${role}`,
    projectId: 'ip_1',
    blob: new Blob(['x'], { type: 'image/png' }),
    thumb: new Blob(['x'], { type: 'image/png' }),
    mime: 'image/png',
    width: 1024,
    height: 1024,
    role,
    usable: 'usable',
    notes,
    sourceRef: '',
    createdAt: 1,
    updatedAt: 1,
  }
}

function setup() {
  const brief = createInputBrief({ characterId: 'xiaoman', styleId: 'IP-04' })
  const spec = createDraftSpec({
    projectId: 'ip_1',
    characterId: 'xiaoman',
    briefId: brief.briefId,
    styleId: 'IP-04',
    versionLabel: 'd1',
  })
  spec.identityLock = {
    faceShape: '圆脸',
    ageImpression: '二十多岁',
    hair: '齐肩黑发，中分',
    eyesAndGlasses: '细框圆眼镜',
    skinAndBlush: '暖白肤色，淡腮红',
    outfit: '卡其围裙',
    accessories: ['旧帆布包'],
    proportions: '2.5 头身',
  }
  spec.visualLock = {
    ...spec.visualLock,
    palette: ['焦糖橙', '墨绿', '米白'],
    lineMaterial: '柔灰彩铅',
    background: '透明或干净纯色',
  }
  spec.doNotChange = ['左耳缺一角', '卡其围裙']
  return { brief, spec }
}

describe('五段式 Prompt', () => {
  it('原型按固定顺序输出五段，并带命名图片职责', () => {
    const { brief, spec } = setup()
    const prompt = buildPrototypePrompt({
      spec,
      styleId: 'IP-04',
      brief,
      photos: [photo('primary_identity'), photo('optional_feature_check', '校正刘海分缝')],
      form: 'full_body',
      background: 'transparent_or_clean_solid',
    })
    const sectionOrder = ['[输入图职责]', '[不可变的人物锁]', '[风格渲染]', '[资产与本轮唯一变量]', '[禁止项]']
    const positions = sectionOrder.map((section) => prompt.indexOf(section))
    expect(positions.every((position) => position >= 0)).toBe(true)
    expect([...positions].sort((a, b) => a - b)).toEqual(positions)
    expect(prompt).toContain('ID-01（primary_identity）')
    expect(prompt).toContain('ID-02（optional_feature_check）')
    expect(prompt).toContain('校正刘海分缝')
    expect(prompt).toContain('text_spec_only')
    expect(prompt).toContain('圆脸')
    expect(prompt).toContain('2.5 头身')
    expect(prompt).toContain('使用约 2.5–3.5 头身的紧凑全身人物')
    expect(prompt).toContain('不要保留真人照片的皮肤纹理')
    expect(prompt).toContain('左耳缺一角')
    expect(prompt).toContain('这是角色原型：根据 ID-01/ID-02 的身份照片建立完整全身')
    expect(prompt).not.toContain('输入图是已确认的 approved_anchor')
  })

  it('资产只使用 approved_anchor，不重新用真人照片设计', () => {
    const { spec } = setup()
    const request: IpAssetRequest = {
      id: 'happy-wave',
      assetForm: 'full_body_sticker',
      variation: '开心挥手',
      targetBackground: 'transparent',
      mutableField: 'gesture',
      lowerGarmentConfirmed: true,
    }
    const prompt = buildAssetPrompt({
      spec: { ...spec, kind: 'frozen', status: 'approved', versionLabel: 'v1' },
      styleId: 'IP-04',
      request,
      background: 'transparent',
    })
    expect(prompt).toContain('ID-01（approved_anchor）')
    expect(prompt).toContain('不使用原始真人照片重新设计角色')
    expect(prompt).toContain('本轮唯一可变项：手势：开心挥手')
    expect(prompt).toContain('真实透明背景')
    expect(prompt).toContain('人物从头顶到鞋底完整出现')
    expect(prompt).toContain('下装、袜子和鞋子按角色卡中性补全')
    expect(prompt).not.toContain('ID-02')
  })

  it('风格禁止项逐条进入负向块', () => {
    const { spec } = setup()
    const prompt = buildAssetPrompt({
      spec,
      styleId: 'IP-04',
      request: {
        id: 'avatar-1',
        assetForm: 'avatar',
        variation: '微笑',
        targetBackground: 'white',
        mutableField: 'expression',
        lowerGarmentConfirmed: true,
      },
      background: 'white',
    })
    expect(prompt).toContain('风格禁止：写实修长比例、坚硬纯黑矢量轮廓、光滑三维渲染、拥挤场景、文字、签名、水印。')
  })

  it('输入图职责在无辅助图时不虚构 ID-02', () => {
    const block = buildInputRoleBlock({
      mode: 'prototype',
      styleId: 'IP-01',
      photos: [photo('primary_identity')],
    })
    expect(block).toContain('ID-01')
    expect(block).not.toContain('ID-02')
  })
})
