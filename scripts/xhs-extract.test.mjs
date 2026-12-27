import assert from 'node:assert/strict'
import { PassThrough } from 'node:stream'
import test from 'node:test'
import {
  assertImageUrl,
  localRequestError,
  readLimited,
  readLimitedText,
  sniffRasterMime,
} from './request-guard.mjs'
import { downloadImages, parseXhsHtml, xhsMiddleware } from './xhs-extract.mjs'

test('prefers the note desc near the title over the author declaration', () => {
  const html = `
    <script>
      window.__INITIAL_STATE__ = {
        "note": {
          "desc":"作者声明：含ai生成内容",
          "title":"突然被这段话治愈了……",
          "desc":"压力已经够大了，还得一边难受一边做该做的事。",
          "user":{"userId":"u1","nickName":"济癫不癫"},
          "imageList":[]
        }
      }
    </script>
  `
  const note = parseXhsHtml(html)
  assert.equal(note.title, '突然被这段话治愈了……')
  assert.equal(note.desc, '压力已经够大了，还得一边难受一边做该做的事。')
  assert.equal(note.author, '济癫不癫')
})

test('falls back to the longest non-author desc when the title is missing', () => {
  const html = `"desc":"作者声明：含ai生成内容" "desc":"短文" "desc":"这是一段更长的笔记正文。"`
  const note = parseXhsHtml(html)
  assert.equal(note.desc, '这是一段更长的笔记正文。')
})

test('strips title and desc hashtags and merges topic tags', () => {
  const html = `
    <script>
      "title":"第4集 | 500个生活冷知识第四集。#冷知识 #冷知识科普 #科普 #图解万物",
      "desc":"正文第一段 #科普",
      "name":"冷知识","type":"topic"
    </script>
  `
  const note = parseXhsHtml(html)
  assert.equal(note.title, '第4集 | 500个生活冷知识第四集。')
  assert.ok(!note.desc.includes('#'))
  assert.deepEqual(note.tags, ['冷知识', '冷知识科普', '科普', '图解万物'])
})

test('assertImageUrl requires exact or dot-prefixed allowed hosts and http(s)', () => {
  assert.equal(assertImageUrl('https://img.xhscdn.com/a.jpg').hostname, 'img.xhscdn.com')
  assert.equal(assertImageUrl('https://douyin.com/a.jpg').hostname, 'douyin.com')
  for (const bad of ['https://evilxhscdn.com/a.jpg', 'https://evildouyin.com/a.jpg', 'https://notdouyinpic.com/a.jpg']) {
    assert.throws(() => assertImageUrl(bad), /配图域名不在允许范围/)
  }
  assert.throws(() => assertImageUrl('ftp://img.xhscdn.com/a.jpg'), /只支持 http/)
})

test('downloadImages rejects redirects before requesting the redirected target', async () => {
  const originalFetch = globalThis.fetch
  const calls = []
  try {
    globalThis.fetch = async (url, init) => {
      calls.push({ url: String(url), redirect: init?.redirect })
      return new Response(null, {
        status: 302,
        headers: { location: 'https://evilxhscdn.com/a.jpg' },
      })
    }
    const result = await downloadImages(['https://img.xhscdn.com/a.jpg'])
    assert.deepEqual(result, [])
    assert.equal(calls.length, 1)
    assert.equal(calls[0].redirect, 'manual')
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('readLimited enforces declared and streamed byte limits without buffering everything', async () => {
  const declared = new Response('abcd', { headers: { 'content-length': '4' } })
  await assert.rejects(() => readLimited(declared, 3, 'too large'), /too large/)

  const stream = new ReadableStream({
    start(controller) {
      const encoder = new TextEncoder()
      controller.enqueue(encoder.encode('ab'))
      controller.enqueue(encoder.encode('cd'))
      controller.close()
    },
  })
  const chunked = new Response(stream)
  await assert.rejects(() => readLimited(chunked, 3, 'too large'), /too large/)

  const noBody = {
    headers: { get: () => null },
    body: null,
    arrayBuffer: async () => new TextEncoder().encode('abc').buffer,
  }
  assert.equal((await readLimited(noBody, 3)).toString(), 'abc')
  await assert.rejects(() => readLimited(noBody, 2, 'too large'), /too large/)
  assert.equal(await readLimitedText(new Response('你好'), 6), '你好')
})

test('sniffRasterMime accepts only raster magic and rejects SVG disguises', () => {
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0])
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  const gif = Buffer.from('GIF89a')
  const webp = Buffer.from('RIFF\x00\x00\x00\x00WEBP')
  const avif = Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from('ftypavif')])
  assert.equal(sniffRasterMime(jpeg, 'image/jpeg'), 'image/jpeg')
  assert.equal(sniffRasterMime(png, 'image/png'), 'image/png')
  assert.equal(sniffRasterMime(gif, 'image/gif'), 'image/gif')
  assert.equal(sniffRasterMime(webp, 'image/webp'), 'image/webp')
  assert.equal(sniffRasterMime(avif, 'image/avif'), 'image/avif')
  assert.equal(sniffRasterMime(png, 'application/octet-stream'), 'image/png')
  assert.throws(() => sniffRasterMime(Buffer.from('<svg></svg>'), 'image/svg+xml'), /不支持的图片格式/)
  assert.throws(() => sniffRasterMime(Buffer.from('<svg></svg>'), 'image/png'), /不支持的图片格式/)
  assert.throws(() => sniffRasterMime(png, 'image/jpeg'), /不支持的图片格式/)
})

test('localRequestError checks loopback host, same-origin, fetch site and JSON', () => {
  const base = { host: '127.0.0.1:5173', 'content-type': 'application/json' }
  assert.equal(localRequestError({ headers: base }, { requireJson: true }), null)
  assert.equal(localRequestError({ headers: { ...base, origin: 'http://127.0.0.1:5173' } }, { requireJson: true }), null)
  assert.equal(localRequestError({ headers: { host: 'localhost:4173' } }), null)
  assert.equal(
    localRequestError({ headers: { ...base, origin: 'https://evil.example' } }, { requireJson: true })?.status,
    403,
  )
  assert.equal(
    localRequestError({ headers: { ...base, 'sec-fetch-site': 'cross-site' } }, { requireJson: true })?.status,
    403,
  )
  assert.equal(
    localRequestError({ headers: { ...base, host: 'evil.example' } }, { requireJson: true })?.status,
    403,
  )
  assert.equal(
    localRequestError({ headers: { ...base, 'content-type': 'text/plain' } }, { requireJson: true })?.status,
    415,
  )
})

test('xhsMiddleware rejects cross-site or non-JSON POST before reading body', async () => {
  const run = (headers) =>
    new Promise((resolve) => {
      const req = new PassThrough()
      req.method = 'POST'
      req.url = '/api/xhs/extract'
      req.headers = headers
      req.destroy = () => {}
      const res = {
        statusCode: 200,
        headers: {},
        setHeader(key, value) {
          this.headers[key.toLowerCase()] = value
        },
        end(payload) {
          resolve({ status: this.statusCode, body: payload ? JSON.parse(payload) : null })
        },
      }
      xhsMiddleware(req, res, () => resolve({ next: true }))
      req.end('{}')
    })
  const crossSite = await run({ host: '127.0.0.1:5173', origin: 'https://evil.example', 'content-type': 'application/json' })
  assert.equal(crossSite.status, 403)
  const textPlain = await run({ host: '127.0.0.1:5173', 'content-type': 'text/plain' })
  assert.equal(textPlain.status, 415)
})
