import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  generateGroupArticle,
  generateGroupVisuals,
  parseGroupArticleText,
  parseGroupVisualsText,
  SOURCE_TEXT_SAMPLE_CHARS,
} from './group-plan'
import type { ReverseArticleSection, ReverseIpCharacter } from './types'

afterEach(() => vi.unstubAllGlobals())

const ARTICLE = JSON.stringify({
  title: '低谷期的七个转机',
  article: '完整文章',
  sections: [
    { title: '一', text: '第一段' },
    { title: '二', text: '第二段' },
    { title: '三', text: '第三段' },
  ],
})

const SECTIONS: ReverseArticleSection[] = [
  { id: 'rs-1', title: '一', text: '第一段', imageHint: '', imageText: '', imagePrompt: '' },
  { id: 'rs-2', title: '二', text: '第二段', imageHint: '', imageText: '', imagePrompt: '' },
  { id: 'rs-3', title: '三', text: '第三段', imageHint: '', imageText: '', imagePrompt: '' },
]

const IP: ReverseIpCharacter = {
  id: 'ip-1',
  name: '小满',
  brief: '一只总在收拾残局的橘猫',
  appearance: '圆脸、短腿、左耳缺一角',
  outfit: '旧卡其围裙',
  colors: '焦糖橙 + 墨绿',
  personality: '嘴硬心软',
  status: 'ready',
  sheetBlob: new Blob(['sheet'], { type: 'image/png' }),
  createdAt: 1,
  updatedAt: 1,
}

function textResponse(content: unknown, finishReason = 'stop') {
  return new Response(
    JSON.stringify({ choices: [{ finish_reason: finishReason, message: { content: JSON.stringify(content) } }] }),
    { status: 200 },
  )
}

describe('parseGroupArticleText', () => {
  it('解析文章和分段，画面字段留空等待第二阶段', () => {
    const result = parseGroupArticleText(`说明\n\`\`\`json\n${ARTICLE}\n\`\`\``)
    expect(result.title).toBe('低谷期的七个转机')
    expect(result.sections).toHaveLength(3)
    expect(result.sections[0].imageHint).toBe('')
    expect(result.sections[0].imageText).toBe('')
    expect(result.sections[0].imagePrompt).toBe('')
    expect(result.sections.every((section) => section.id.length > 0)).toBe(true)
  })

  it('兼容字符串段落并在缺文章时拼接段落', () => {
    const result = parseGroupArticleText(
      JSON.stringify({ sections: ['第一段', '第二段', '第三段'] }),
    )
    expect(result.article).toBe('第一段\n\n第二段\n\n第三段')
  })

  it('超过十段时截断并给 warning', () => {
    const result = parseGroupArticleText(
      JSON.stringify({
        article: 'article',
        sections: Array.from({ length: 12 }, (_, index) => ({ title: String(index), text: `段落 ${index}` })),
      }),
    )
    expect(result.sections).toHaveLength(10)
    expect(result.warning).toContain('超过 10 段')
  })

  it('缺少段落、非法 JSON 时抛错', () => {
    expect(() => parseGroupArticleText(JSON.stringify({ sections: [] }))).toThrow(/不足 3 段/)
    expect(() => parseGroupArticleText('not json')).toThrow(/合法 JSON/)
  })
})

describe('parseGroupVisualsText', () => {
  it('按顺序匹配分段 id，返回中文提示和英文 Prompt', () => {
    const result = parseGroupVisualsText(
      JSON.stringify({
        seriesTitle: '家庭渐好七迹象',
        sections: [
          { imageHint: '猫把床铺好', imageText: '家渐好，必有话暖', imagePrompt: 'The cat makes the bed in a dim room' },
          { imageHint: '桌上一杯水', imageText: '家渐好，必有饭热', imagePrompt: 'The cat sits at a desk with a glass of water' },
          { imageHint: '窗边等天亮', imageText: '家渐好，必有灯亮', imagePrompt: 'The cat waits by the window before dawn' },
        ],
      }),
      SECTIONS,
    )
    expect(result.seriesTitle).toBe('家庭渐好七迹象')
    expect(result.sections.map((section) => section.id)).toEqual(['rs-1', 'rs-2', 'rs-3'])
    expect(result.sections[0].imageText).toBe('家渐好，必有话暖')
    expect(result.sections[0].imagePrompt).toContain('makes the bed')
  })

  it('数量不一致或缺少字段时抛错，不回退正文', () => {
    expect(() =>
      parseGroupVisualsText(
        JSON.stringify({ seriesTitle: '七迹象', sections: [{ imageHint: '一', imageText: '一', imagePrompt: 'one' }] }),
        SECTIONS,
      ),
    ).toThrow(/数量/)
    expect(() =>
      parseGroupVisualsText(
        JSON.stringify({ sections: [
          { imageHint: '一', imageText: '一', imagePrompt: 'one' },
          { imageHint: '二', imageText: '二', imagePrompt: 'two' },
          { imageHint: '三', imageText: '三', imagePrompt: 'three' },
        ] }),
        SECTIONS,
      ),
    ).toThrow(/缺少 seriesTitle/)
    expect(() =>
      parseGroupVisualsText(
        JSON.stringify({ seriesTitle: '七迹象', sections: [
          { imageHint: '一', imageText: '一', imagePrompt: 'one' },
          { imageHint: '二', imagePrompt: 'two' },
          { imageHint: '三', imageText: '三', imagePrompt: 'three' },
        ] }),
        SECTIONS,
      ),
    ).toThrow(/缺少 imageText/)
    expect(() =>
      parseGroupVisualsText(
        JSON.stringify({ seriesTitle: '七迹象', sections: [
          { imageHint: '一', imageText: '一' },
          { imageHint: '二', imageText: '二', imagePrompt: 'two' },
          { imageHint: '三', imageText: '三', imagePrompt: 'three' },
        ] }),
        SECTIONS,
      ),
    ).toThrow(/缺少 imagePrompt/)
  })
})

describe('generateGroupArticle', () => {
  it('请求只带纯风格和头尾采样的正文，不传 analysis.subject', async () => {
    const bodies: Array<Record<string, unknown>> = []
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body)) as Record<string, unknown>)
      return textResponse(JSON.parse(ARTICLE))
    }))
    const source = `${'甲'.repeat(SOURCE_TEXT_SAMPLE_CHARS)}${'乙'.repeat(300)}`
    await generateGroupArticle({
      textSettings: { textBaseUrl: 'http://mock.test/v1', textApiKey: 'k', textModel: 'm' },
      stylePrompt: 'style-only prompt',
      articleStyle: '克制、分点、结尾提问',
      sourceText: source,
      suggestedSections: 5,
      keywords: '低谷期重建生活',
    })
    const user = (bodies[0].messages as Array<{ content: string }>)[1].content
    expect(user).toContain('style-only prompt')
    expect(user).toContain('克制、分点、结尾提问')
    expect(user).toContain('低谷期重建生活')
    expect(user).not.toContain('analysis')
    expect(user).toContain('[...中间省略...]')
    expect(user).toContain('乙')
    expect(user.length).toBeLessThan(source.length)
  })

  it('finish_reason=length 时提示截断', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => textResponse({ title: 'x' }, 'length')))
    await expect(
      generateGroupArticle({
        textSettings: { textBaseUrl: 'http://mock.test/v1', textApiKey: 'k', textModel: 'm' },
        stylePrompt: 'style',
        keywords: 'topic',
      }),
    ).rejects.toThrow(/截断/)
  })
})

describe('generateGroupVisuals', () => {
  it('请求带最终文章、全部分段、纯风格和 IP 设定', async () => {
    const bodies: Array<Record<string, unknown>> = []
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body)) as Record<string, unknown>)
      return textResponse({
        seriesTitle: '家庭渐好七迹象',
        sections: SECTIONS.map((section, index) => ({
          id: section.id,
          imageHint: `画面 ${index + 1}`,
          imageText: `短句 ${index + 1}`,
          imagePrompt: `English scene ${index + 1}`,
        })),
      })
    }))
    const result = await generateGroupVisuals({
      textSettings: { textBaseUrl: 'http://mock.test/v1', textApiKey: 'k', textModel: 'm' },
      stylePrompt: 'style-only prompt',
      ip: IP,
      title: '新文章',
      article: '完整文章正文',
      sections: SECTIONS,
    })
    expect(result.seriesTitle).toBe('家庭渐好七迹象')
    expect(result.sections).toHaveLength(3)
    expect(result.sections[0].imageText).toBe('短句1')
    const user = (bodies[0].messages as Array<{ content: string }>)[1].content
    expect(user).toContain('完整文章正文')
    expect(user).toContain('小满')
    expect(user).toContain('圆脸')
    expect(user).toContain('style-only prompt')
    expect(user).toContain('第一段')
    expect(user).toContain('seriesTitle')
  })
})
