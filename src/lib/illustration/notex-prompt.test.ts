import { describe, expect, it } from 'vitest'
import { buildNoTextShotPrompt, buildShotPrompt } from './prompt'

const FIELDS = {
  theme: '两个断点',
  structure: 'Workflow' as const,
  coreIdea: '静态规则进入动态系统时，断点会显形。',
  characterAction: '小黑搬规则文件',
  composition: '小黑站在传送带旁，两个断点卡住纸箱。',
  elements: ['传送带', '纸箱'],
  labels: ['规则', '断点', '系统'],
}

describe('单张无字母版 Prompt', () => {
  it('保留小黑 IP 和构图，但禁止模型画任何文字', () => {
    const prompt = buildNoTextShotPrompt(FIELDS)
    expect(prompt).toContain('小黑')
    expect(prompt).toContain(FIELDS.composition)
    expect(prompt).toContain('NO Chinese characters')
    expect(prompt).toContain('top 12%')
    expect(prompt).toContain('bottom 20%')
    expect(prompt).toContain('no other people')
    expect(prompt).toContain('no disembodied hands')
    expect(prompt).toContain('No cat ears')
    expect(prompt).toContain('no animal ears')
    expect(prompt).not.toContain('Chinese handwritten labels')
    expect(prompt).not.toContain('Sparse red/orange/blue handwritten')
    expect(prompt).not.toContain('规则 / 断点 / 系统')
  })

  it('自定义 IP 不套用小黑解剖约束', () => {
    const prompt = buildNoTextShotPrompt(FIELDS, {
      mode: 'custom',
      name: '阿灰',
      appearance: 'a small gray cat with a red scarf',
    })
    expect(prompt).not.toContain('no cat ears')
    expect(prompt).not.toContain('no animal ears')
  })

  it('缺构图时抛中文错误，不提交半成品', () => {
    expect(() => buildNoTextShotPrompt({ ...FIELDS, composition: '' })).toThrow('缺少画面构图')
  })

  it('旧 Prompt 仍保留 labels，供 legacy 项目使用', () => {
    const prompt = buildShotPrompt(FIELDS)
    expect(prompt).toContain('Chinese handwritten labels')
    expect(prompt).toContain('规则 / 断点 / 系统')
  })
})
