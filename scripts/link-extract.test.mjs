import assert from 'node:assert/strict'
import test from 'node:test'
import {
  assertLinkUrl,
  detectPlatform,
  extractUrlFromText,
  linkMiddleware,
  normalizeDouyinSource,
  normalizeXhsSource,
  parseCount,
  parsePublished,
} from './link-extract.mjs'

test('detects xiaohongshu and douyin hosts only', () => {
  assert.equal(detectPlatform('https://xhslink.com/o/abc'), 'xhs')
  assert.equal(detectPlatform('https://www.xiaohongshu.com/explore/123'), 'xhs')
  assert.equal(detectPlatform('https://v.douyin.com/abc/'), 'douyin')
  assert.equal(detectPlatform('https://www.douyin.com/video/123'), 'douyin')
  assert.equal(detectPlatform('https://example.com/video/123'), null)
  assert.equal(detectPlatform('not a url'), null)
})

test('extracts the first link from share text and trims punctuation', () => {
  const text = '鸡不可湿、椒麻鸡 https://xhslink.com/o/1DPCHeAk9De，打开小红书即可看到'
  assert.equal(extractUrlFromText(text), 'https://xhslink.com/o/1DPCHeAk9De')
  assert.equal(extractUrlFromText('没有链接'), '')
})

test('rejects non-platform links', () => {
  assert.throws(() => assertLinkUrl('https://example.com/post/1'), /只支持小红书或抖音链接/)
  assert.throws(() => assertLinkUrl('ftp://xhslink.com/o/1'), /只支持 http/)
  assert.deepEqual(assertLinkUrl('https://xhslink.com/o/1'), {
    url: 'https://xhslink.com/o/1',
    platform: 'xhs',
  })
})

test('parses counts with 万/亿 and keeps zero', () => {
  assert.equal(parseCount('1.2万'), 12000)
  assert.equal(parseCount('3亿'), 300000000)
  assert.equal(parseCount('1.2w'), 12000)
  assert.equal(parseCount(0), 0)
  assert.equal(parseCount('0'), 0)
  assert.equal(parseCount(''), null)
  assert.equal(parseCount('abc'), null)
})

test('published dates fall back to empty instead of raw text', () => {
  assert.equal(parsePublished('2026-10-14 13:19:18').startsWith('2026-10-14'), true)
  assert.equal(parsePublished('昨天'), '')
  assert.equal(parsePublished(''), '')
})

test('douyin imageUrls exclude the cover', () => {
  const source = normalizeDouyinSource(
    { url: 'https://v.douyin.com/x/' },
    {
      url: 'https://www.douyin.com/note/1',
      aweme: {
        aweme_id: '1',
        desc: '标题',
        images: [{ url_list: ['https://img/1.webp'] }],
        video: { cover: { url_list: ['https://img/cover.webp'] } },
        statistics: { digg_count: 0 },
      },
    },
  )
  assert.deepEqual(source.imageUrls, ['https://img/1.webp'])
  assert.equal(source.coverUrl, 'https://img/cover.webp')
  assert.equal(source.contentId, '1')
  assert.equal(source.stats.likes, 0)
})

test('xhs source parses counts from strings', () => {
  const source = normalizeXhsSource(
    { url: 'https://xhslink.com/o/1' },
    {
      url: 'https://www.xiaohongshu.com/explore/abc123',
      source: {
        title: '标题',
        desc: '正文',
        author: '作者',
        tags: [],
        imageUrls: ['https://img/1.webp'],
        publishedAt: '2026-10-14T13:19:18.000Z',
        stats: { likes: '1.2万', collects: 0, comments: '3', shares: null },
      },
    },
  )
  assert.equal(source.stats.likes, 12000)
  assert.equal(source.stats.collects, 0)
  assert.equal(source.stats.comments, 3)
  assert.equal(source.contentId, 'abc123')
})

test('strips title and caption hashtags on xhs/douyin and merges tags', () => {
  const xhs = normalizeXhsSource(
    { url: 'https://xhslink.com/o/1' },
    {
      url: 'https://www.xiaohongshu.com/explore/abc123',
      source: {
        title: '第4集 | 500个生活冷知识第四集。#冷知识 #冷知识科普 #科普 #图解万物',
        desc: '正文第一段 #科普。 正文第二段',
        author: '作者',
        tags: ['#冷知识', '冷知识科普'],
        imageUrls: ['https://img/1.webp'],
        stats: {},
      },
    },
  )
  assert.equal(xhs.title, '第4集 | 500个生活冷知识第四集。')
  assert.ok(!xhs.caption.includes('#'))
  assert.deepEqual(xhs.tags, ['冷知识', '冷知识科普', '科普', '图解万物'])

  const douyin = normalizeDouyinSource(
    { url: 'https://v.douyin.com/x/' },
    {
      url: 'https://www.douyin.com/note/1',
      aweme: {
        aweme_id: '1',
        desc: '标题 #冷知识#科普',
        text_extra: [{ hashtag_name: '#冷知识' }, { hashtag_name: '图解万物' }],
        images: [],
        statistics: {},
      },
    },
  )
  assert.equal(douyin.title, '标题')
  assert.ok(!douyin.caption.includes('#'))
  assert.deepEqual(douyin.tags, ['冷知识', '图解万物', '科普'])
})

test('douyin accepts script-extracted urlList image arrays and keeps long signed URLs', () => {
  const long = `https://p3-pc-sign.douyinpic.com/tos-cn-i-0813/o${'a'.repeat(360)}~tplv-dy-aweme-images:q75.webp?biz_tag=aweme_images&x-signature=abc`
  const source = normalizeDouyinSource(
    { url: 'https://v.douyin.com/x/' },
    {
      url: 'https://www.douyin.com/note/2',
      dom: {
        title: '标题',
        author: '作者',
        publishedAt: '2026-10-14 13:19:18',
        stats: { likes: '1.2万', collects: 2, comments: 3, shares: 4 },
        images: [long, 'https://p9-pc-sign.douyinpic.com/tos-cn-i-0813/o2~tplv-dy-aweme-images:q75.webp'],
      },
      aweme: {
        aweme_id: '2',
        desc: '正文',
        images: [{ urlList: ['https://p3-pc-sign.douyinpic.com/tos-cn-i-0813/o1~tplv-dy-aweme-images:q75.webp'] }],
        statistics: {},
      },
    },
  )
  assert.deepEqual(source.imageUrls, [
    'https://p3-pc-sign.douyinpic.com/tos-cn-i-0813/o1~tplv-dy-aweme-images:q75.webp',
    long,
    'https://p9-pc-sign.douyinpic.com/tos-cn-i-0813/o2~tplv-dy-aweme-images:q75.webp',
  ])
  assert.equal(source.imageUrls[1].length > 400, true)
  assert.equal(source.stats.likes, null)
  assert.equal(source.stats.collects, null)
})

function invokeLinkMiddleware(input) {
  return new Promise((resolve, reject) => {
    const res = {
      statusCode: 200,
      headers: {},
      setHeader(key, value) {
        this.headers[key.toLowerCase()] = String(value)
      },
      end(payload) {
        resolve({ status: this.statusCode, headers: this.headers, body: payload })
      },
    }
    const req = { method: input.method, url: input.url, headers: input.headers }
    Promise.resolve(linkMiddleware(req, res, () => resolve({ next: true }))).catch(reject)
  })
}

test('link image proxy rejects spoofed host and SVG, and adds safe headers for raster images', async () => {
  const originalFetch = globalThis.fetch
  try {
    const blocked = await invokeLinkMiddleware({
      method: 'GET',
      url: '/api/link/image?url=https://evilxhscdn.com/a.png',
      headers: { host: '127.0.0.1:5173' },
    })
    assert.equal(blocked.status, 403)

    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
    globalThis.fetch = async () =>
      new Response(png, { status: 200, headers: { 'content-type': 'image/png' } })
    const ok = await invokeLinkMiddleware({
      method: 'GET',
      url: '/api/link/image?url=https://img.xhscdn.com/a.png',
      headers: { host: '127.0.0.1:5173' },
    })
    assert.equal(ok.status, 200)
    assert.equal(ok.headers['content-type'], 'image/png')
    assert.equal(ok.headers['x-content-type-options'], 'nosniff')
    assert.match(ok.headers['content-security-policy'], /sandbox/)

    globalThis.fetch = async () =>
      new Response('<svg xmlns="http://www.w3.org/2000/svg"></svg>', {
        status: 200,
        headers: { 'content-type': 'image/svg+xml' },
      })
    const svg = await invokeLinkMiddleware({
      method: 'GET',
      url: '/api/link/image?url=https://img.xhscdn.com/a.svg',
      headers: { host: '127.0.0.1:5173' },
    })
    assert.equal(svg.status, 403)

    const calls = []
    globalThis.fetch = async (url, init) => {
      calls.push({ url: String(url), redirect: init?.redirect })
      return new Response(null, { status: 302, headers: { location: 'http://127.0.0.1/a.png' } })
    }
    const redirect = await invokeLinkMiddleware({
      method: 'GET',
      url: '/api/link/image?url=https://img.xhscdn.com/a.png',
      headers: { host: '127.0.0.1:5173' },
    })
    assert.equal(redirect.status, 403)
    assert.equal(calls.length, 1)
    assert.equal(calls[0].redirect, 'manual')
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('link jobs middleware rejects cross-site requests and non-JSON posts', async () => {
  const crossSite = await invokeLinkMiddleware({
    method: 'POST',
    url: '/api/link/jobs',
    headers: {
      host: '127.0.0.1:5173',
      origin: 'https://evil.example',
      'content-type': 'application/json',
    },
  })
  assert.equal(crossSite.status, 403)
  const textPlain = await invokeLinkMiddleware({
    method: 'POST',
    url: '/api/link/jobs',
    headers: { host: '127.0.0.1:5173', 'content-type': 'text/plain' },
  })
  assert.equal(textPlain.status, 415)
})
