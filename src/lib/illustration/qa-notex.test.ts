import { describe, expect, it } from 'vitest'
import { buildIllustrationQaSystemPrompt, buildQaUserText } from './qa'

const SHOT = {
  theme: '两个断点',
  coreIdea: '静态规则进入动态系统时，断点会显形。',
  structure: 'Workflow',
  characterAction: '小黑搬规则文件',
  labels: ['规则', '断点', '系统'],
}

describe('无字版 QA 清单', () => {
  it('caption-v1 使用无字必过项，不再要求图内标注', () => {
    const prompt = buildIllustrationQaSystemPrompt('小黑', 'caption-v1')
    expect(prompt).toContain('画面里没有任何文字')
    expect(prompt).toContain('顶部约 12%、底部约 20%')
    expect(prompt).not.toContain('中文标注少、短、能读')
  })

  it('legacy 仍使用上游 12+10+6 清单', () => {
    const prompt = buildIllustrationQaSystemPrompt('小黑', 'legacy')
    expect(prompt).toContain('中文标注少、短、能读')
    expect(prompt).not.toContain('画面里没有任何文字')
  })

  it('无字版用户消息不把 labels 当成图内要求', () => {
    const text = buildQaUserText(SHOT, '小黑', 'caption-v1')
    expect(text).toContain('排版层会另加标题和标注')
    expect(text).not.toContain('建议中文标注：规则')
  })

  it('无字版带语义判定原则，避免把固有色、纹理和刻度当成违规', () => {
    const prompt = buildIllustrationQaSystemPrompt('小黑', 'caption-v1')
    expect(prompt).toContain('不按字面抠细节')
    expect(prompt).toContain('物体固有色不算违规')
    expect(prompt).toContain('钟表/仪表刻度数字')
    expect(prompt).toContain('边缘或主观问题不要列成 must-pass')
  })

  it('legacy 共享颜色与严重度原则，但不加无文字专用规则', () => {
    const prompt = buildIllustrationQaSystemPrompt('小黑', 'legacy')
    expect(prompt).toContain('物体固有色不算违规')
    expect(prompt).not.toContain('钟表/仪表刻度数字')
  })
})
