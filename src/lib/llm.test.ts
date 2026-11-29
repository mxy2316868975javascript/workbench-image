import { describe, expect, it } from 'vitest'
import { readApiErrorDetail, summarizeHtmlError } from './llm'

describe('readApiErrorDetail', () => {
  it('优先取 OpenAI 兼容的 error.message', async () => {
    const res = new Response(JSON.stringify({ error: { message: 'bad request' } }), {
      status: 400,
      headers: { 'content-type': 'application/json' },
    })
    expect(await readApiErrorDetail(res)).toBe('bad request')
  })

  it('网关 HTML 错误页只保留标题，不再把标签塞进错误详情', async () => {
    const html =
      '<!DOCTYPE html><html class="no-js ie6 oldie" lang="en-US"><head><title>ai.windstack.dev | 504: Gateway time-out</title></head><body><h1>Gateway time-out</h1></body></html>'
    const res = new Response(html, {
      status: 504,
      statusText: 'Gateway Time-out',
      headers: { 'content-type': 'text/html; charset=UTF-8' },
    })
    const detail = await readApiErrorDetail(res)
    expect(detail).toContain('上游网关返回 HTML 错误页')
    expect(detail).toContain('504')
    expect(detail).toContain('Gateway time-out')
    expect(detail).not.toContain('<')
  })

  it('没有 content-type 时也能按正文识别 HTML', async () => {
    const res = new Response('<html><body><title>Bad gateway</title></body></html>', { status: 502 })
    const detail = await readApiErrorDetail(res)
    expect(detail).toBe('上游网关返回 HTML 错误页（Bad gateway），不是模型输出')
  })

  it('普通文本折叠空白后保留', async () => {
    const res = new Response('  relay   stream\n error  ', { status: 502 })
    expect(await readApiErrorDetail(res)).toBe('relay stream error')
  })

  it('HTML 没有标题时退回状态码', () => {
    expect(summarizeHtmlError('<html><body>no title</body></html>', 504, 'Gateway Time-out')).toBe(
      '上游网关返回 HTML 错误页（504 Gateway Time-out），不是模型输出',
    )
  })
})
