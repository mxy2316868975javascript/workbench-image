import { afterEach, describe, expect, it, vi } from 'vitest'
import { parseReversePromptText, reversePromptFromImage, REVERSE_SYSTEM_PROMPT } from './vision'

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
