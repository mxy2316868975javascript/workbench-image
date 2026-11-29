import { describe, expect, it } from 'vitest'
import { buildClassicPanelPrompt, buildComicPanelParams, CLASSIC_CHARACTER, CLASSIC_VISUAL_DNA } from './prompt'

describe('classic panel prompt', () => {
  it('包含古风画风、固定角色、顶部留白与严格无字约束', () => {
    const prompt = buildClassicPanelPrompt({
      visual: '小女孩穿蓝袍站在院子里',
      slot: 'top',
      index: 0,
      total: 12,
    })
    expect(prompt).toContain('3:2 horizontal illustration')
    expect(prompt).toContain(CLASSIC_VISUAL_DNA)
    expect(prompt).toContain(CLASSIC_CHARACTER)
    expect(prompt).toContain('upper 20%')
    expect(prompt).toContain('NO Chinese characters')
    expect(prompt).toContain('Panel 1 of 12 (upper panel)')
    expect(prompt).toContain('Expression:')
    expect(prompt).toContain('vary across panels')
  })

  it('有参考图时追加角色一致性说明', () => {
    const prompt = buildClassicPanelPrompt({
      visual: '小女孩在窗边看花',
      slot: 'bottom',
      index: 1,
      total: 12,
      hasReference: true,
    })
    expect(prompt).toContain('Reference image')
    expect(prompt).toContain('same face')
    expect(prompt).toContain('lower panel')
  })

  it('现代场景保留人物脸，但不写古装', () => {
    const prompt = buildClassicPanelPrompt({
      visual: '现代城市街道，女孩穿米色毛衣，抬头看白鸟',
      slot: 'top',
      index: 0,
      total: 2,
      sceneEra: 'modern',
    })
    expect(prompt).toContain('modern Chinese everyday life')
    expect(prompt).toContain('sweater')
    expect(prompt).not.toContain('Chinese ancient costume storybook')
    expect(prompt).not.toContain('The same ancient Chinese little girl')
  })

  it('缺画面描述时拒绝编译', () => {
    expect(() =>
      buildClassicPanelPrompt({ visual: ' ', slot: 'top', index: 0, total: 2 }),
    ).toThrow('缺少无字画面描述')
  })

  it('沿用 1536x1024 的 3:2 生图参数', () => {
    expect(buildComicPanelParams()).toMatchObject({
      size: '1536x1024',
      quality: 'high',
      output_format: 'png',
    })
  })
})
