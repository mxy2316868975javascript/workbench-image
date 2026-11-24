import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  parseReversePromptText,
  reversePromptFromImage,
  reversePromptFromImages,
  REVERSE_GROUP_SYSTEM_PROMPT,
  REVERSE_SYSTEM_PROMPT,
} from './vision'

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('parseReversePromptText', () => {
  it('解析 JSON 围栏并归一化分析字段', () => {
    const result = parseReversePromptText('```json\n{"prompt":"a cat on a chair","analysis":{"subject":"猫","style":"写实","composition":"居中","lighting":"柔光","color":"暖色","text":"","negative":"模糊"}}\n```')
    expect(result.prompt).toBe('a cat on a chair')
    expect(result.analysis).toEqual({
      subject: '猫',
      style: '写实',
      composition: '居中',
      lighting: '柔光',
      color: '暖色',
      text: '',
      negative: '模糊',
    })
    expect(result.warning).toBeUndefined()
  })

  it('容忍模型在 JSON 前后加说明文字', () => {
    const result = parseReversePromptText('好的，结果如下：\n{"prompt":"a red dot"}\n希望有帮助。')
    expect(result.prompt).toBe('a red dot')
    expect(result.analysis).toBeUndefined()
  })

  it('JSON 解析失败时把原文作为 Prompt 并给出警告', () => {
    const result = parseReversePromptText('a cinematic photo of a rainy street')
    expect(result.prompt).toBe('a cinematic photo of a rainy street')
    expect(result.warning).toContain('未返回可解析的 JSON')
  })

  it('空内容直接报错', () => {
    expect(() => parseReversePromptText('   ')).toThrow('模型没有返回内容')
  })

  it('系统提示词包含 JSON 结构要求', () => {
    expect(REVERSE_SYSTEM_PROMPT).toContain('"prompt"')
    expect(REVERSE_SYSTEM_PROMPT).toContain('"analysis"')
    expect(REVERSE_GROUP_SYSTEM_PROMPT).toContain('articleStyle')
    expect(REVERSE_GROUP_SYSTEM_PROMPT).toContain('sourceText')
    expect(REVERSE_GROUP_SYSTEM_PROMPT).toContain('纯视觉风格')
    expect(REVERSE_GROUP_SYSTEM_PROMPT).toContain('禁止出现具体角色')
    expect(REVERSE_GROUP_SYSTEM_PROMPT).toContain('单幅插画')
  })
})

describe('reversePromptFromImage', () => {
  it('把图片作为 image_url 发给视觉端点并解析结果', async () => {
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as {
        messages: Array<{ content: unknown }>
      }
      expect(JSON.stringify(body)).toContain('image_url')
      expect(JSON.stringify(body)).toContain('data:image/png;base64,')
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: '{"prompt":"a minimal test image","analysis":{"subject":"测试"}}' } }],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      )
    })
    vi.stubGlobal('fetch', fetchMock)

    const result = await reversePromptFromImage(new Blob(['image-bytes'], { type: 'image/png' }), {
      visionBaseUrl: 'http://127.0.0.1:9999/v1',
      visionApiKey: 'sk-test',
      visionModel: 'vision-model',
    })
    expect(result.prompt).toBe('a minimal test image')
    expect(result.analysis?.subject).toBe('测试')
    expect(fetchMock).toHaveBeenCalledWith(
      'http://127.0.0.1:9999/v1/chat/completions',
      expect.objectContaining({ method: 'POST' }),
    )
  })

  it('整组图片一次请求并保留每个 image_url', async () => {
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as {
        messages: Array<{ content: Array<{ type: string }> }>
      }
      const parts = body.messages[1].content
      expect(parts.filter((part) => part.type === 'image_url')).toHaveLength(3)
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: JSON.stringify({ prompt: 'shared style', articleStyle: '克制叙事', sourceText: '标题', suggestedSections: 7 }) } }],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      )
    })
    vi.stubGlobal('fetch', fetchMock)
    const result = await reversePromptFromImages(
      [new Blob(['1'], { type: 'image/png' }), new Blob(['2'], { type: 'image/png' }), new Blob(['3'], { type: 'image/png' })],
      { visionBaseUrl: 'http://127.0.0.1:9999/v1', visionApiKey: 'k', visionModel: 'm' },
    )
    expect(result.prompt).toBe('shared style')
    expect(result.articleStyle).toBe('克制叙事')
    expect(result.suggestedSections).toBe(7)
    expect(result.stylePromptVersion).toBe(2)
  })

  it('整组 data URL 超过上限时拒绝请求', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const huge = new Blob([new Uint8Array(10 * 1024 * 1024)], { type: 'image/png' })
    await expect(
      reversePromptFromImages(
        [huge, huge],
        { visionBaseUrl: 'http://127.0.0.1:9999/v1', visionApiKey: 'k', visionModel: 'm' },
      ),
    ).rejects.toThrow('这组图片压缩后仍然过大')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('整组 finish_reason=length 时明确提示截断，而不是笼统的空内容', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(
          JSON.stringify({ choices: [{ finish_reason: 'length', message: { content: '' } }] }),
          { status: 200 },
        ),
      ),
    )
    await expect(
      reversePromptFromImages(
        [new Blob(['x'], { type: 'image/png' })],
        { visionBaseUrl: 'http://127.0.0.1:9999/v1', visionApiKey: 'k', visionModel: 'm' },
      ),
    ).rejects.toThrow(/截断/)
  })

  it('上游非 2xx 时抛出可读错误', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(JSON.stringify({ error: { message: 'no vision support' } }), { status: 400 }),
      ),
    )
    await expect(
      reversePromptFromImage(new Blob(['x'], { type: 'image/png' }), {
        visionBaseUrl: 'http://127.0.0.1:9999/v1',
        visionApiKey: 'k',
        visionModel: 'm',
      }),
    ).rejects.toThrow('HTTP 400：no vision support')
  })
})
