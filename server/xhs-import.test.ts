import type { IncomingMessage, ServerResponse } from 'node:http'
import { describe, expect, it, vi } from 'vitest'
import {
  buildEgoScript,
  createXhsHandler,
  fetchXhsImage,
  parseEgoOutput,
  XhsImportError,
  xhsImportPlugin,
  XHS_IMPORT_API_PREFIX,
  type EgoRawResult,
  type XhsImportOptions,
} from './xhs-import'

const SHARE_TEXT =
  '家道衰微的7个征兆，你中了几条？ 一家人过日子，最怕... https://xhslink.cn/o/2umqTr3fYB6 这篇笔记在【小红书】等你发现~'

const IMAGE_1 =
  'https://sns-webpic-qc.xhscdn.com/202611230922/19a07c604274e3392950878356508edc/1040g008327i5fsudng6g5qn78dcj5t091gh5ql8!nd_dft_wlteh_webp_3'
const IMAGE_2 =
  'https://sns-webpic-qc.xhscdn.com/202611230922/a7023e8b639a958739d5ecf2ed3b41d2/1040g2sg327isd3k2n6k05qn78dcj5t09dcfbe00!nd_dft_wlteh_webp_3'

const RAW_RESULT: EgoRawResult = {
  finalUrl:
    'https://www.xiaohongshu.com/explore/6af907810000000023013df7?xsec_token=CB4haFs3hIm2In2ejLYclpAsSJSLd6SF3MYCj_vUFICYo=&xsec_source=app_share',
  noteId: '6af907810000000023013df7',
  title: '家道衰微的7个征兆，你中了几条？',
  author: '鹅叔',
  desc: '',
  noteType: 'normal',
  stateImages: [IMAGE_1, IMAGE_2],
  detailImages: [IMAGE_2, IMAGE_1],
  pageImages: [],
  stateFound: true,
  loginRequired: false,
}

function fakeRequest(url: string, overrides: Partial<IncomingMessage> = {}): IncomingMessage {
  return {
    method: 'GET',
    url,
    socket: { remoteAddress: '127.0.0.1' },
    headers: { host: '127.0.0.1:5173' },
    ...overrides,
  } as unknown as IncomingMessage
}

function fakeResponse() {
  const chunks: Buffer[] = []
  const state = {
    headersSent: false,
    statusCode: 0,
    headers: {} as Record<string, string | number>,
    writeHead(status: number, headers: Record<string, string | number>) {
      state.statusCode = status
      state.headers = headers
      state.headersSent = true
      return state
    },
    end(chunk?: Buffer | string) {
      if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
    },
  }
  return {
    res: state as unknown as ServerResponse,
    status: () => state.statusCode,
    header: (name: string) => state.headers[name],
    body: () => Buffer.concat(chunks).toString('utf8'),
  }
}

async function callHandler(
  url: string,
  options: XhsImportOptions = {},
  reqOverrides: Partial<IncomingMessage> = {},
) {
  const handler = createXhsHandler(options)
  const { res, status, header, body } = fakeResponse()
  await handler(fakeRequest(url, reqOverrides), res)
  const text = body()
  let json: Record<string, unknown>
  try {
    json = JSON.parse(text) as Record<string, unknown>
  } catch {
    json = { raw: text }
  }
  return { status: status(), header, json }
}

describe('buildEgoScript', () => {
  it('把链接和任务名安全地嵌入脚本', () => {
    const tricky = 'https://xhslink.cn/o/abc";process.exit(1);//'
    const script = buildEgoScript(tricky, 'xhs-test')
    expect(script).toContain(`const NOTE_URL = ${JSON.stringify(tricky)}`)
    expect(script).toContain('taskSpace(TASK_NAME)')
    expect(script).toContain('task.finish({ keep: [] })')
    expect(script).toContain('.media-container')
    // 危险内容只会出现在 JSON 字符串字面量里，不能形成可执行代码
    expect(script).toContain(JSON.stringify(tricky))
  })
})

describe('parseEgoOutput', () => {
  it('从夹杂日志的输出里提取结果行', () => {
    const stdout = [
      '[ego-browser:notice] something',
      `__XHS_IMPORT_RESULT__${JSON.stringify(RAW_RESULT)}`,
      'done',
    ].join('\n')
    expect(parseEgoOutput(stdout)).toMatchObject({
      noteId: RAW_RESULT.noteId,
      title: RAW_RESULT.title,
      stateImages: RAW_RESULT.stateImages,
    })
  })

  it('错误标记转成可读错误', () => {
    expect(() =>
      parseEgoOutput('__XHS_IMPORT_ERROR__{"message":"页面打不开"}'),
    ).toThrowError(/页面打不开/)
  })

  it('没有结果标记时报错', () => {
    expect(() => parseEgoOutput('nothing here')).toThrowError(/没有返回解析结果/)
  })
})

describe('createXhsHandler', () => {
  it('解析成功时返回笔记和图片', async () => {
    const runEgo = vi.fn(async () => RAW_RESULT)
    const result = await callHandler(
      `/note?url=${encodeURIComponent(SHARE_TEXT)}`,
      { runEgo },
    )
    expect(result.status).toBe(200)
    expect(result.json.ok).toBe(true)
    const note = result.json.note as { title: string; author: string; images: Array<{ url: string }> }
    expect(note.title).toBe(RAW_RESULT.title)
    expect(note.author).toBe('鹅叔')
    expect(note.images).toHaveLength(2)
    expect(runEgo).toHaveBeenCalledWith('https://xhslink.cn/o/2umqTr3fYB6')
  })

  it('保留笔记正文 desc，供文案风格参考', async () => {
    const desc = '一家人过日子，最怕的不是穷，而是几个征兆同时出现。'
    const result = await callHandler(
      `/note?url=${encodeURIComponent('https://xhslink.cn/o/desc-test-unique')}`,
      { runEgo: async () => ({ ...RAW_RESULT, desc }) },
    )
    expect(result.status).toBe(200)
    expect((result.json.note as { desc: string }).desc).toBe(desc)
  })

  it('同一篇笔记第二次解析命中缓存', async () => {
    const shareUrl = 'https://xhslink.cn/o/cache-test-1'
    const runEgo = vi.fn(async () => ({ ...RAW_RESULT, noteId: '111111111111111111111111' }))
    const first = await callHandler(`/note?url=${encodeURIComponent(shareUrl)}`, { runEgo })
    const second = await callHandler(`/note?url=${encodeURIComponent(shareUrl)}`, { runEgo })
    expect(first.status).toBe(200)
    expect(second.status).toBe(200)
    expect(runEgo).toHaveBeenCalledTimes(1)
  })

  it('非小红书链接返回 400', async () => {
    const result = await callHandler('/note?url=https%3A%2F%2Fexample.com%2Fabc')
    expect(result.status).toBe(400)
    expect(result.json.code).toBe('not_xhs_link')
    expect(result.header('cache-control')).toBe('no-store')
    expect(result.header('content-type')).toBe('application/json; charset=utf-8')
  })

  it('拒绝 POST、未知路径、空参数和超长参数', async () => {
    const post = await callHandler('/note?url=https%3A%2F%2Fxhslink.cn%2Fo%2Fpost', {}, { method: 'POST' })
    expect(post.status).toBe(405)
    expect(post.json.code).toBe('bad_request')

    const unknown = await callHandler('/unknown')
    expect(unknown.status).toBe(404)
    expect(unknown.json.code).toBe('bad_request')

    const empty = await callHandler('/note?url=')
    expect(empty.status).toBe(400)
    expect(empty.json.code).toBe('bad_request')

    const long = await callHandler(`/note?url=${'x'.repeat(4097)}`)
    expect(long.status).toBe(400)
    expect(long.json.code).toBe('bad_request')
  })

  it('拒绝非回环 Host、Origin 和 absolute-form 路径', async () => {
    const badHost = await callHandler('/note?url=https%3A%2F%2Fxhslink.cn%2Fo%2Fhost', {}, {
      headers: { host: 'evil.example' },
    })
    expect(badHost.status).toBe(403)

    const badOrigin = await callHandler('/note?url=https%3A%2F%2Fxhslink.cn%2Fo%2Forigin', {}, {
      headers: { host: '127.0.0.1:5173', origin: 'https://evil.example' },
    })
    expect(badOrigin.status).toBe(403)

    const absolute = await callHandler('https://evil.example/note?url=x')
    expect(absolute.status).toBe(403)
  })

  it('ego 被重定向到非小红书页面时拒绝', async () => {
    const runEgo = vi.fn(async () => ({
      ...RAW_RESULT,
      noteId: '333333333333333333333333',
      finalUrl: 'https://evil.com/phishing',
    }))
    const result = await callHandler(
      `/note?url=${encodeURIComponent('https://xhslink.cn/o/redirect-test')}`,
      { runEgo },
    )
    expect(result.status).toBe(400)
    expect(result.json.code).toBe('not_xhs_link')
  })

  it('登录/验证页返回明确错误', async () => {
    const runEgo = vi.fn(async () => {
      throw new XhsImportError('login_required', '需要登录', 502)
    })
    const result = await callHandler(
      `/note?url=${encodeURIComponent('https://xhslink.cn/o/login-test')}`,
      { runEgo },
    )
    expect(result.status).toBe(502)
    expect(result.json.code).toBe('login_required')
  })

  it('没有图片时返回 no_images', async () => {
    const runEgo = vi.fn(async () => ({
      ...RAW_RESULT,
      noteId: '222222222222222222222222',
      stateImages: [],
      detailImages: [],
      pageImages: [],
    }))
    const result = await callHandler(
      `/note?url=${encodeURIComponent('https://xhslink.cn/o/no-image')}`,
      { runEgo },
    )
    expect(result.status).toBe(502)
    expect(result.json.code).toBe('no_images')
  })

  it('拒绝非本机请求', async () => {
    const result = await callHandler(
      `/note?url=${encodeURIComponent(SHARE_TEXT)}`,
      { runEgo: vi.fn(async () => RAW_RESULT) },
      { socket: { remoteAddress: '192.168.1.20' } } as unknown as Partial<IncomingMessage>,
    )
    expect(result.status).toBe(403)
  })

  it('图片代理拒绝内网 / 非 CDN 地址', async () => {
    const blocked = await callHandler(
      `/image?url=${encodeURIComponent('http://127.0.0.1:8080/a.png')}`,
    )
    expect(blocked.status).toBe(400)
    expect(blocked.json.code).toBe('image_not_allowed')

    const evil = await callHandler(
      `/image?url=${encodeURIComponent('https://evil.com/a.png')}`,
    )
    expect(evil.status).toBe(400)
  })

  it('图片代理返回二进制和防嗅探头', async () => {
    const fetchImage = vi.fn(async () => ({
      contentType: 'image/webp',
      body: Buffer.from('RIFFxxxxWEBP'),
    }))
    const handler = createXhsHandler({ fetchImage })
    const { res, status, header, body } = fakeResponse()
    await handler(
      fakeRequest(`/image?url=${encodeURIComponent(IMAGE_1)}`),
      res,
    )
    expect(status()).toBe(200)
    expect(header('content-type')).toBe('image/webp')
    expect(header('content-length')).toBe(Buffer.byteLength('RIFFxxxxWEBP'))
    expect(header('cache-control')).toBe('private, max-age=3600')
    expect(header('x-content-type-options')).toBe('nosniff')
    expect(body()).toBe('RIFFxxxxWEBP')
  })

  it('图片过大时返回 413', async () => {
    const fetchImage = vi.fn(async () => {
      throw new XhsImportError('image_too_large', '图片超过限制', 413)
    })
    const result = await callHandler(`/image?url=${encodeURIComponent(IMAGE_1)}`, { fetchImage })
    expect(result.status).toBe(413)
    expect(result.json.code).toBe('image_too_large')
  })
})

describe('fetchXhsImage 参数校验', () => {
  it('在发请求前拒绝内网地址', async () => {
    await expect(fetchXhsImage('http://127.0.0.1/a.webp')).rejects.toMatchObject({
      code: 'image_not_allowed',
    })
  })

  it('拒绝伪装域名', async () => {
    await expect(fetchXhsImage('https://xhscdn.com.evil.com/a.webp')).rejects.toMatchObject({
      code: 'image_not_allowed',
    })
  })
})

describe('xhsImportPlugin', () => {
  it('在 dev 和 preview 都挂载同一个 API 前缀', () => {
    const plugin = xhsImportPlugin({ runEgo: vi.fn(async () => RAW_RESULT) })
    const mounts: string[] = []
    const logger = { warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn(), clearScreen: vi.fn() }
    const server = {
      config: { logger },
      middlewares: { use: (prefix: string) => mounts.push(prefix) },
    }
    const configureServer = (
      (typeof plugin.configureServer === 'function' ? plugin.configureServer : plugin.configureServer?.handler) as
        | ((server: never) => unknown)
        | undefined
    )
    const configurePreviewServer = (
      (typeof plugin.configurePreviewServer === 'function' ? plugin.configurePreviewServer : plugin.configurePreviewServer?.handler) as
        | ((server: never) => unknown)
        | undefined
    )
    configureServer?.(server as never)
    configurePreviewServer?.(server as never)
    expect(mounts).toEqual([XHS_IMPORT_API_PREFIX, XHS_IMPORT_API_PREFIX])
  })
})
