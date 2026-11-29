import { describe, expect, it } from 'vitest'
import {
  buildVariantRenderPrompt,
  buildVariantUserPrompt,
  parseGarmentVariantPlan,
} from './variant'
import { sanitizeSpec } from './spec'

const spec = sanitizeSpec({
  category: 'knit',
  silhouette: '宽松',
  fabrics: ['羊毛混纺'],
  colors: [{ name: '深灰', hex: '#3a3a3a', area: '主色' }],
})

describe('parseGarmentVariantPlan', () => {
  it('解析改动与英文 Prompt', () => {
    const plan = parseGarmentVariantPlan(
      JSON.stringify({
        name: '雾蓝针织',
        changes: [{ field: '颜色', from: '深灰', to: '雾蓝' }],
        prompt: 'A oversized knit sweater in mist blue.',
      }),
      'color',
    )
    expect(plan.name).toBe('雾蓝针织')
    expect(plan.changes).toHaveLength(1)
    expect(plan.prompt).toContain('mist blue')
  })

  it('没有明确改动时拒绝', () => {
    expect(() =>
      parseGarmentVariantPlan(JSON.stringify({ name: '空方案', changes: [], prompt: 'x' }), 'color'),
    ).toThrow(/没有任何明确改动/)
  })

  it('缺少 Prompt 时拒绝', () => {
    expect(() =>
      parseGarmentVariantPlan(JSON.stringify({ name: '方案', changes: [{ field: '颜色', to: '蓝' }] }), 'color'),
    ).toThrow(/缺少英文生图 Prompt/)
  })

  it('非法 JSON 给出可重试错误', () => {
    expect(() => parseGarmentVariantPlan('随便写点', 'fabric')).toThrow(/不是合法 JSON/)
  })
})

describe('buildVariantRenderPrompt', () => {
  it('统一追加不复刻与去标识约束', () => {
    const prompt = buildVariantRenderPrompt({ prompt: 'A linen shirt in olive.' })
    expect(prompt).toContain('A linen shirt in olive.')
    expect(prompt).toContain("Do not reproduce the source photo's composition")
    expect(prompt).toContain('No logo, no brand marks, no text')
    expect(prompt).toContain('copyrighted print')
  })

  it('重复调用不会叠加约束', () => {
    const first = buildVariantRenderPrompt({ prompt: 'A linen shirt in olive.' })
    const second = buildVariantRenderPrompt({ prompt: first })
    expect(second).toBe(first)
  })
})

describe('buildVariantUserPrompt', () => {
  it('带出版型、面料和改动方向', () => {
    const user = buildVariantUserPrompt(spec, 'fabric', '换成亚麻')
    expect(user).toContain('针织衫')
    expect(user).toContain('羊毛混纺')
    expect(user).toContain('换面料')
    expect(user).toContain('换成亚麻')
  })

  it('未填写要求时给出明确指令', () => {
    const user = buildVariantUserPrompt(spec, 'silhouette', '')
    expect(user).toContain('请按改动方向提出一个具体方案')
  })
})
