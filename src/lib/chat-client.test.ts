import { afterEach, describe, expect, it, vi } from 'vitest'
import { contentToText, requestChatJson, streamChat } from './chat-client'
import type { OperationResultPatch, OperationTrace } from './operation-log'

afterEach(() => {
  vi.restoreAllMocks()
})

describe('chat-client', () => {
  it('规范化非流式请求地址、请求体和响应内容', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({ choices: [{ finish_reason: 'stop', message: { content: [{ text: 'hello' }, 'world'] } }] }),
        { status: 200 },
      ),
    )

    const choice = await requestChatJson({
      baseUrl: 'https://example.test/v1///',
      apiKey: 'secret',
      model: 'text-model',
      messages: [{ role: 'user', content: 'hi' }],
      temperature: 0.2,
      maxTokens: 100,
    })

    expect(fetchMock).toHaveBeenCalledWith(
      'https://example.test/v1/chat/completions',
      expect.objectContaining({
        method: 'POST',
        headers: { Authorization: 'Bearer secret', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: 'text-model',
          messages: [{ role: 'user', content: 'hi' }],
          temperature: 0.2,
          max_tokens: 100,
          stream: false,
        }),
      }),
    )
    expect(choice).toEqual({ finishReason: 'stop', content: [{ text: 'hello' }, 'world'] })
    expect(contentToText(choice.content)).toBe('hello\nworld')
  })

  it('把请求、HTTP 状态和 usage 写入 trace', async () => {
    const events: Array<{ level: string; phase: string }> = []
    const results: OperationResultPatch[] = []
    const trace: OperationTrace = {
      id: 'op-test',
      event: (level, phase) => { events.push({ level, phase }) },
      progress: () => {},
      attempt: () => {},
      result: (patch) => { results.push(patch) },
    }
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          choices: [{ finish_reason: 'stop', message: { content: 'hello' } }],
          usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
        }),
        { status: 200 },
      ),
    )

    const choice = await requestChatJson({
      baseUrl: 'https://example.test/v1',
      apiKey: 'secret',
      model: 'text-model',
      messages: [{ role: 'user', content: 'hi' }],
      maxTokens: 100,
      trace,
    })

    expect(choice.usage).toEqual({ input_tokens: 10, output_tokens: 5, total_tokens: 15 })
    expect(events.some((event) => event.phase === 'request')).toBe(true)
    expect(events.some((event) => event.phase === 'http')).toBe(true)
    expect(results[0]).toMatchObject({ contentChars: 5, usage: { total_tokens: 15 }, finishReason: 'stop' })
  })

  it('保留上游错误读取和缺少端点/模型的门禁', async () => {
    await expect(
      requestChatJson({ baseUrl: '', apiKey: '', model: 'model', messages: [], maxTokens: 10 }),
    ).rejects.toThrow('还没有配置文本端点')
    await expect(
      requestChatJson({ baseUrl: 'https://example.test', apiKey: '', model: '', messages: [], maxTokens: 10 }),
    ).rejects.toThrow('还没有配置文本模型')

    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ error: { message: 'bad request' } }), { status: 400, statusText: 'Bad Request' }),
    )
    await expect(
      requestChatJson({ baseUrl: 'https://example.test', apiKey: '', model: 'model', messages: [], maxTokens: 10 }),
    ).rejects.toThrow('HTTP 400：bad request')
  })

  it('解析流式正文、reasoning、finish_reason 和 DONE', async () => {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        const encoder = new TextEncoder()
        controller.enqueue(encoder.encode('data: {"choices":[{"delta":{"reasoning_content":"think"}}]}\n\n'))
        controller.enqueue(encoder.encode('data: {"choices":[{"delta":{"content":"hello"}}]}\n\n'))
        controller.enqueue(encoder.encode('data: {"choices":[{"finish_reason":"stop","delta":{}}]}\n\n'))
        controller.enqueue(encoder.encode('data: [DONE]\n\n'))
        controller.close()
      },
    })
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(body, { status: 200 }))

    const events = []
    for await (const event of streamChat({
      baseUrl: 'https://example.test/v1',
      apiKey: '',
      model: 'model',
      messages: [],
      maxTokens: 10,
    })) {
      events.push(event)
    }

    expect(events).toEqual([
      { finishReason: undefined, content: undefined, reasoning: 'think' },
      { finishReason: undefined, content: 'hello', reasoning: undefined },
      { finishReason: 'stop', content: undefined, reasoning: undefined },
    ])
  })

  it('端点忽略 stream:true、直接返回完整 JSON 时按单事件处理', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({ choices: [{ finish_reason: 'stop', message: { content: '{"prompt":"x"}' } }] }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ),
    )

    const events = []
    for await (const event of streamChat({
      baseUrl: 'https://example.test/v1',
      apiKey: '',
      model: 'model',
      messages: [],
      maxTokens: 10,
    })) {
      events.push(event)
    }

    expect(events).toEqual([{ finishReason: 'stop', content: '{"prompt":"x"}' }])
  })

  it('流式请求遇到 200 HTML 时给出可读错误，而不是空成功', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response('<!DOCTYPE html><html><head><title>504 Gateway time-out</title></head></html>', {
        status: 200,
        headers: { 'content-type': 'text/html' },
      }),
    )

    const run = async () => {
      for await (const _event of streamChat({
        baseUrl: 'https://example.test/v1',
        apiKey: '',
        model: 'model',
        messages: [],
        maxTokens: 10,
      })) {
        /* 忽略 */
      }
    }
    await expect(run()).rejects.toThrow(/HTML 错误页/)
  })
})
