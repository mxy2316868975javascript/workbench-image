import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  buildPlanUserPrompt,
  clampShots,
  generateIllustrationPlan,
  parseIllustrationPlan,
  replanShot,
  splitArticleParagraphs,
} from './plan'
import { DEFAULT_ILLUSTRATION_SETTINGS, type IllustrationShot } from '../types'

const ARTICLE = [
  '第一段：很多人把配图当成装饰，结果每段都配一张，读者反而记不住。',
  '第二段：真正值得画的是认知锚点，比如前后对比、流程断点、承接路径。',
  '第三段：小黑必须参与核心动作，不能站在角落当吉祥物。',
  '第四段：颜色要克制，橙色只画主路径，红色只标问题，蓝色只做补充。',
].join('\n\n')

function textResponse(content: unknown, finishReason = 'stop') {
  return new Response(
    JSON.stringify({
      choices: [{ finish_reason: finishReason, message: { content: JSON.stringify(content) } }],
    }),
    { status: 200 },
  )
}

const PLAN = {
  title: '正文配图测试',
  shots: [
    {
      afterParagraph: 1,
      theme: '两个断点',
      coreIdea: '静态规则和动态上下文之间有两个断点',
      structure: 'Workflow',
      characterAction: '小黑站在两段断开的传送带之间搬规则文件',
      elements: ['传送带', 'rules 文件', '压缩砖'],
      labels: ['规则', '断点', '上下文'],
    },
    {
      afterParagraph: 99,
      theme: '颜色分工',
      coreIdea: '橙红蓝各自只做一件事',
      structure: '方法分层',
      characterAction: '小黑把三种颜色分别塞进三个抽屉',
      elements: '抽屉 / 色卡 / 标签',
      labels: '橙色 / 红色 / 蓝色 / 主路径 / 问题 / 补充',
    },
  ],
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('splitArticleParagraphs', () => {
  it('按空行拆段并过滤空块', () => {
    expect(splitArticleParagraphs(ARTICLE)).toHaveLength(4)
    expect(splitArticleParagraphs('\n\n  \n')).toEqual([])
  })
})

describe('parseIllustrationPlan', () => {
  it('解析 7 个字段，结构名原样保留，段落越界被夹住', () => {
    const result = parseIllustrationPlan(JSON.stringify(PLAN), 4)
    expect(result.title).toBe('正文配图测试')
    expect(result.shots).toHaveLength(2)
    expect(result.shots[0]).toMatchObject({
      afterParagraph: 1,
      theme: '两个断点',
      coreIdea: '静态规则和动态上下文之间有两个断点',
      structure: 'Workflow',
      characterAction: '小黑站在两段断开的传送带之间搬规则文件',
      elements: ['传送带', 'rules 文件', '压缩砖'],
      labels: ['规则', '断点', '上下文'],
    })
    expect(result.shots[1].afterParagraph).toBe(4)
    expect(result.shots[1].elements).toEqual(['抽屉', '色卡', '标签'])
    expect(result.shots[0].composition).toBeUndefined()
    expect(result.shots[0].id.length).toBeGreaterThan(0)
  })

  it('兼容 markdown 围栏和 shots 别名', () => {
    const result = parseIllustrationPlan(
      `说明\n\`\`\`json\n${JSON.stringify({ title: 'x', items: PLAN.shots })}\n\`\`\``,
      4,
    )
    expect(result.shots).toHaveLength(2)
  })

  it('未知结构名跳过并给出 warning，不静默改结构', () => {
    const result = parseIllustrationPlan(
      JSON.stringify({
        shots: [
          { ...PLAN.shots[0], structure: '金字塔' },
          PLAN.shots[1],
        ],
      }),
      4,
    )
    expect(result.shots).toHaveLength(1)
    expect(result.warnings.some((item) => item.includes('结构类型'))).toBe(true)
  })

  it('超过 9 条截断，0 条抛错', () => {
    const many = Array.from({ length: 12 }, (_, index) => ({
      ...PLAN.shots[0],
      theme: `主题 ${index}`,
    }))
    const result = parseIllustrationPlan(JSON.stringify({ shots: many }), 4)
    expect(result.shots).toHaveLength(9)
    expect(result.warnings.some((item) => item.includes('上游上限'))).toBe(true)
    expect(() => parseIllustrationPlan(JSON.stringify({ shots: [] }), 4)).toThrow('没有返回有效')
    expect(() => parseIllustrationPlan('not json', 4)).toThrow('不是合法 JSON')
  })

  it('clampShots 只负责上限和空数组', () => {
    expect(clampShots([1, 2, 3]).shots).toEqual([1, 2, 3])
    expect(clampShots(Array.from({ length: 10 }, (_, i) => i)).warning).toContain('前 9 条')
    expect(() => clampShots([])).toThrow('没有返回有效')
  })
})

describe('buildPlanUserPrompt', () => {
  it('按段落编号，并写明默认 4-8 条和不平均配图', () => {
    const prompt = buildPlanUserPrompt(ARTICLE, '测试文章')
    expect(prompt).toContain('文章标题：测试文章')
    expect(prompt).toContain('文章共 4 段')
    expect(prompt).toContain('【段落 1】')
    expect(prompt).toContain('【段落 4】')
    expect(prompt).toContain('4-8 条')
    expect(prompt).toContain('不要平均配图')
  })
})

describe('generateIllustrationPlan', () => {
  it('请求体带系统规则和编号正文，返回解析结果', async () => {
    const calls: Array<Record<string, unknown>> = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init: RequestInit) => {
        calls.push(JSON.parse(String(init.body)))
        return textResponse(PLAN)
      }),
    )
    const result = await generateIllustrationPlan({
      textSettings: DEFAULT_ILLUSTRATION_SETTINGS,
      article: ARTICLE,
      title: '测试文章',
    })
    expect(result.shots).toHaveLength(2)
    const body = calls[0] as { messages: Array<{ role: string; content: string }> }
    expect(body.messages[0].content).toContain('默认 4-8 张')
    expect(body.messages[0].content).toContain('结构类型只能从这 8 种里选 1 个')
    expect(body.messages[1].content).toContain('【段落 1】')
  })

  it('自定义 IP 和风格参考只影响计划，不进入最终 Prompt', async () => {
    const calls: Array<Record<string, unknown>> = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init: RequestInit) => {
        calls.push(JSON.parse(String(init.body)))
        return textResponse(PLAN)
      }),
    )
    await generateIllustrationPlan({
      textSettings: DEFAULT_ILLUSTRATION_SETTINGS,
      article: ARTICLE,
      title: '测试文章',
      characterName: '小蓝',
      styleBrief: '左右对比 + 三个分点',
    })
    const body = calls[0] as { messages: Array<{ role: string; content: string }> }
    expect(body.messages[0].content).toContain('小蓝必须承担')
    expect(body.messages[0].content).not.toContain('小黑')
    expect(body.messages[1].content).toContain('小蓝承担核心动作')
    expect(body.messages[1].content).toContain('参考配图风格')
    expect(body.messages[1].content).toContain('左右对比 + 三个分点')
    expect(body.messages[1].content).toContain('不要改变小黑视觉 DNA')
  })

  it('finish_reason=length 时抛截断错误', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => textResponse({ shots: [] }, 'length')),
    )
    await expect(
      generateIllustrationPlan({
        textSettings: DEFAULT_ILLUSTRATION_SETTINGS,
        article: ARTICLE,
      }),
    ).rejects.toThrow('截断')
  })
})

describe('replanShot', () => {
  it('只返回当前 shot，并保留原 id', async () => {
    const current: IllustrationShot = {
      id: 'ish_keep',
      afterParagraph: 2,
      theme: '旧主题',
      coreIdea: '旧核心',
      structure: '概念隐喻',
      characterAction: '旧动作',
      elements: ['旧元素'],
      labels: ['旧标注'],
      updatedAt: 1,
    }
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => textResponse({ shots: [PLAN.shots[0]] })),
    )
    const next = await replanShot({
      textSettings: DEFAULT_ILLUSTRATION_SETTINGS,
      article: ARTICLE,
      shot: current,
      instruction: '换一个更怪的隐喻',
    })
    expect(next.id).toBe('ish_keep')
    expect(next.theme).toBe('两个断点')
  })
})
