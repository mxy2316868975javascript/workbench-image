import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  COMPOSITION_SYSTEM_PROMPT,
  buildCompositionUserPrompt,
  generateComposition,
  parseComposition,
} from './composition'
import { XIAOHEI_COPY_BLACKLIST, XIAOHEI_PROP_POOL } from './xiaohei'
import { DEFAULT_ILLUSTRATION_SETTINGS } from '../types'

const INPUT = {
  theme: '两个断点',
  coreIdea: '静态规则和动态上下文之间有两个断点',
  structure: 'Workflow' as const,
  characterAction: '小黑站在两段断开的传送带之间搬规则文件',
  elements: ['传送带', 'rules 文件'],
  labels: ['规则', '断点'],
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('COMPOSITION_SYSTEM_PROMPT', () => {
  it('包含上游三步法、物件池和全部反复刻清单', () => {
    expect(COMPOSITION_SYSTEM_PROMPT).toContain('把抽象概念换成一个物理动作')
    expect(COMPOSITION_SYSTEM_PROMPT).toContain('把系统结构换成一个低科技物件')
    expect(COMPOSITION_SYSTEM_PROMPT).toContain('让小黑承担动作')
    for (const prop of XIAOHEI_PROP_POOL) {
      expect(COMPOSITION_SYSTEM_PROMPT).toContain(prop)
    }
    for (const item of XIAOHEI_COPY_BLACKLIST) {
      expect(COMPOSITION_SYSTEM_PROMPT).toContain(item)
    }
  })
})

describe('buildCompositionUserPrompt', () => {
  it('把 shot 字段、结构画法参考和段落原文交给模型', () => {
    const prompt = buildCompositionUserPrompt(INPUT, '这一段讲的是断点。')
    expect(prompt).toContain('配图主题：两个断点')
    expect(prompt).toContain('结构类型：Workflow')
    expect(prompt).toContain('结构画法参考')
    expect(prompt).toContain('左侧输入')
    expect(prompt).toContain('所在段落原文')
    expect(prompt).toContain('这一段讲的是断点。')
  })

  it('自定义 IP 时点名主角，不写小黑', () => {
    const prompt = buildCompositionUserPrompt({ ...INPUT, characterName: '小蓝' })
    expect(prompt).toContain('本图主角是 小蓝')
    expect(prompt).toContain('不是小黑')
  })
})

describe('parseComposition', () => {
  it('解析 JSON composition', () => {
    expect(parseComposition(JSON.stringify({ composition: '小黑把纸团压成三种形状' }))).toBe(
      '小黑把纸团压成三种形状',
    )
  })

  it('缺少字段或非法 JSON 时抛错', () => {
    expect(() => parseComposition(JSON.stringify({ composition: '' }))).toThrow('缺少 composition')
    expect(() => parseComposition('不是 JSON')).toThrow('不是合法 JSON')
  })
})

describe('generateComposition', () => {
  it('返回 composition，请求体带系统方法和用户字段', async () => {
    const calls: Array<Record<string, unknown>> = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init: RequestInit) => {
        calls.push(JSON.parse(String(init.body)))
        return new Response(
          JSON.stringify({
            choices: [
              {
                finish_reason: 'stop',
                message: { content: JSON.stringify({ composition: '小黑把两段传送带用纸箱接起来' }) },
              },
            ],
          }),
          { status: 200 },
        )
      }),
    )
    const composition = await generateComposition({
      textSettings: DEFAULT_ILLUSTRATION_SETTINGS,
      input: INPUT,
    })
    expect(composition).toBe('小黑把两段传送带用纸箱接起来')
    const body = calls[0] as { messages: Array<{ role: string; content: string }> }
    expect(body.messages[0].content).toContain('反复刻')
    expect(body.messages[1].content).toContain('配图主题：两个断点')
  })
})
