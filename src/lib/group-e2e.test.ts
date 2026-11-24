import { afterEach, describe, expect, it, vi } from 'vitest'
import { generateGroupArticle, generateGroupVisuals } from './group-plan'
import { reversePromptFromImages } from './vision'
import type { ReverseIpCharacter } from './types'

describe('整组反推 → 文章 → 画面方案 mock flow', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('整组请求带多图；文章请求不带图片；画面请求带 IP', async () => {
    const requests: Array<Record<string, unknown>> = []
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => {
      const payload = JSON.parse(String(init?.body)) as Record<string, unknown>
      requests.push(payload)
      const messages = payload.messages as Array<{ role: string; content: unknown }>
      const userContent = messages[1].content
      const hasImages = Array.isArray(userContent) && userContent.some(
        (part) => !!part && typeof part === 'object' && (part as { type?: unknown }).type === 'image_url',
      )
      const system = String(messages[0].content)
      let result: unknown
      if (hasImages) {
        result = {
          prompt: 'style-only editorial illustration, muted palette',
          analysis: { subject: '原笔记里的白鸭', style: 'editorial' },
          articleStyle: '克制、分点、结尾提问',
          sourceText: '标题：原文',
          suggestedSections: 3,
        }
      } else if (system.includes('内容改写')) {
        result = {
          title: '新主题标题',
          article: '一篇新文章',
          sections: [
            { title: '一', text: '第一段' },
            { title: '二', text: '第二段' },
            { title: '三', text: '第三段' },
          ],
        }
      } else {
        result = {
          seriesTitle: '家庭渐好七迹象',
          sections: [
            { imageHint: '橘猫把床铺好', imageText: '家渐好，必有话暖', imagePrompt: 'The orange cat makes the bed' },
            { imageHint: '橘猫坐在桌边', imageText: '家渐好，必有饭热', imagePrompt: 'The orange cat sits at a desk' },
            { imageHint: '橘猫在窗边等天亮', imageText: '家渐好，必有灯亮', imagePrompt: 'The orange cat waits by the window' },
          ],
        }
      }
      return new Response(JSON.stringify({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(result) } }] }), { status: 200 })
    }))

    const visionSettings = { visionBaseUrl: 'http://mock.test/v1', visionApiKey: 'mock', visionModel: 'mock' }
    const textSettings = { textBaseUrl: 'http://mock.test/v1', textApiKey: 'mock', textModel: 'mock-text' }
    const ip: ReverseIpCharacter = {
      id: 'ip-1',
      name: '小满',
      brief: '一只总在收拾残局的橘猫',
      appearance: '圆脸、短腿',
      outfit: '旧围裙',
      colors: '焦糖橙',
      personality: '嘴硬心软',
      status: 'ready',
      sheetBlob: new Blob(['sheet'], { type: 'image/png' }),
      createdAt: 1,
      updatedAt: 1,
    }

    const group = await reversePromptFromImages(
      [new Blob(['1'], { type: 'image/png' }), new Blob(['2'], { type: 'image/png' }), new Blob(['3'], { type: 'image/png' })],
      visionSettings,
    )
    expect(group.stylePromptVersion).toBe(2)
    const article = await generateGroupArticle({
      textSettings,
      stylePrompt: group.prompt,
      articleStyle: group.articleStyle,
      sourceText: group.sourceText,
      suggestedSections: group.suggestedSections,
      keywords: '低谷期重建生活',
    })
    const visuals = await generateGroupVisuals({
      textSettings,
      stylePrompt: group.prompt,
      ip,
      title: article.title,
      article: article.article,
      sections: article.sections,
    })

    const firstContent = (requests[0].messages as Array<{ content: Array<{ type: string }> }>)[1].content
    const secondContent = (requests[1].messages as Array<{ content: unknown }>)[1].content
    const thirdContent = (requests[2].messages as Array<{ content: string }>)[1].content
    expect(firstContent.filter((part) => part.type === 'image_url')).toHaveLength(3)
    expect(Array.isArray(secondContent)).toBe(false)
    expect(thirdContent).toContain('小满')
    expect(group.prompt).toBe('style-only editorial illustration, muted palette')
    expect(article.sections).toHaveLength(3)
    expect(visuals.sections).toHaveLength(3)
    expect(visuals.seriesTitle).toBe('家庭渐好七迹象')
    expect(visuals.sections[0].imageText).toBe('家渐好，必有话暖')
    expect(visuals.sections[0].imagePrompt).toContain('makes the bed')
  })
})
