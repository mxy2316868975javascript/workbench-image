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
    const result = parseReversePromptText('```json\n{"prompt":"a cat on a chair","analysis":{"anchors":["猫居中","窗边侧光"],"subject":"猫","style":"写实","composition":"居中","lens":"50mm 平视","depth":"猫在前景，窗户在后景","lighting":"柔光","color":"暖色","texture":"毛发细腻","mood":"安静","postprocess":"轻微胶片颗粒","text":"","negative":"模糊"}}\n```')
    expect(result.prompt).toBe('a cat on a chair')
    expect(result.analysis).toEqual({
      anchors: ['猫居中', '窗边侧光'],
      subject: '猫',
      style: '写实',
      composition: '居中',
      lens: '50mm 平视',
      depth: '猫在前景，窗户在后景',
      lighting: '柔光',
      color: '暖色',
      texture: '毛发细腻',
      mood: '安静',
      postprocess: '轻微胶片颗粒',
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
    expect(REVERSE_SYSTEM_PROMPT).toContain('视觉锚点')
    expect(REVERSE_SYSTEM_PROMPT).toContain('"anchors"')
    expect(REVERSE_SYSTEM_PROMPT).toContain('省略')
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
        stream?: boolean
        messages: Array<{ content: Array<{ type: string }> }>
      }
      const parts = body.messages[1].content
      expect(parts.filter((part) => part.type === 'image_url')).toHaveLength(3)
      // 整组反推走流式，避免网关把长时间无响应的请求掐断
      expect(body.stream).toBe(true)
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: JSON.stringify({ prompt: 'shared style', articleStyle: '克制叙事', sourceText: '标题', suggestedSections: 7 }) } }],
        }),
        { status: 200 },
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

  it('整组反推按 SSE 流式累加内容后再解析 JSON', async () => {
    const encoder = new TextEncoder()
    const sse = [
      `data: ${JSON.stringify({ choices: [{ delta: { content: '{"prompt":"streamed style",' } }] })}`,
      '',
      `data: ${JSON.stringify({ choices: [{ delta: { content: '"articleStyle":"分点叙事"}' } }] })}`,
      '',
      `data: ${JSON.stringify({ choices: [{ finish_reason: 'stop', delta: {} }] })}`,
      '',
      'data: [DONE]',
      '',
    ].join('\n')
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode(sse))
        controller.close()
      },
    })
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } })),
    )

    const result = await reversePromptFromImages(
      [new Blob(['1'], { type: 'image/png' })],
      { visionBaseUrl: 'http://127.0.0.1:9999/v1', visionApiKey: 'k', visionModel: 'm' },
    )
    expect(result.prompt).toBe('streamed style')
    expect(result.articleStyle).toBe('分点叙事')
  })

  it('流式中途断开且没有 finish_reason 时拒绝半截 Prompt', async () => {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(
          new TextEncoder().encode(
            `data: ${JSON.stringify({ choices: [{ delta: { content: '{"prompt":"half' } }] })}\n\n`,
          ),
        )
        controller.close()
      },
    })
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } })),
    )

    await expect(
      reversePromptFromImages(
        [new Blob(['1'], { type: 'image/png' })],
        { visionBaseUrl: 'http://127.0.0.1:9999/v1', visionApiKey: 'k', visionModel: 'm' },
      ),
    ).rejects.toThrow(/提前中断/)
  })

  it('整组反推把笔记标题和正文作为文案优先参考', async () => {
    let userText = ''
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as {
        messages: Array<{ content: Array<{ type: string; text?: string }> }>
      }
      userText = body.messages[1].content[0].text ?? ''
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: JSON.stringify({ prompt: 'shared style', articleStyle: '克制叙事', sourceText: '正文', suggestedSections: 5 }) } }],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      )
    }))
    await reversePromptFromImages(
      [new Blob(['1'], { type: 'image/png' })],
      { visionBaseUrl: 'http://127.0.0.1:9999/v1', visionApiKey: 'k', visionModel: 'm' },
      { noteTitle: '家道衰微的7个征兆', noteText: '一家人过日子，最怕几个征兆同时出现。' },
    )
    expect(userText).toContain('笔记标题：家道衰微的7个征兆')
    expect(userText).toContain('笔记正文：')
    expect(userText).toContain('最怕几个征兆同时出现')
    expect(userText).toContain('不继承原图视觉风格')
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
