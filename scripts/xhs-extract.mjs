/**
 * 小红书分享页提取（仅 dev/preview）。
 * 浏览器只贴链接，本地 Node 服务读取分享页、下载配图，转成 data URL 交给前端做视觉分析。
 * 不走第三方服务，不把 Cookie 或 Key 带进前端。
 */
import { execFile } from 'node:child_process'
import {
  assertImageUrl,
  fetchImage,
  localRequestError,
  readLimited,
  readLimitedText,
} from './request-guard.mjs'

export { assertImageUrl }

const MOBILE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'
const MAX_HTML_BYTES = 3_000_000
const MAX_IMAGE_BYTES = 8_000_000
const MAX_IMAGES = 18
const CACHE_TTL = 10 * 60 * 1000
const CACHE_LIMIT = 8
const MAX_CACHE_BYTES = 32 * 1024 * 1024
const ALLOWED_HOSTS = ['xhslink.cn', 'xhslink.com', 'xiaohongshu.com']

const cache = new Map()
let cacheBytes = 0
const inflight = new Map()

function isAllowedHost(hostname) {
  const host = hostname.toLowerCase()
  return ALLOWED_HOSTS.includes(host) || host.endsWith('.xiaohongshu.com')
}

function assertAllowedUrl(value) {
  let parsed
  try {
    parsed = new URL(value)
  } catch {
    throw new Error('链接格式不对')
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('只支持 http(s) 链接')
  }
  if (!isAllowedHost(parsed.hostname)) {
    throw new Error('只支持小红书分享链接')
  }
  return parsed
}

function decodeJsonString(raw) {
  try {
    return JSON.parse(`"${raw}"`)
  } catch {
    return raw.replace(/\\n/g, '\n').replace(/\\t/g, '\t').replace(/\\"/g, '"')
  }
}

function decodeHtmlEntities(value) {
  return value
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
}

const HASHTAG_TOKEN_PATTERN =
  /[#＃]([^#＃\s[\]【】，。！？、；：,.!?;:）)】\]」』]+)(?:[\[【][^\]】]*[\]】][#＃]?)?/gu

function cleanTagText(raw) {
  let tag = String(raw ?? '').trim().replace(/^[#＃]+/, '').replace(/\s+/g, '')
  tag = tag.replace(/[\[【][^\]】]*[\]】][#＃]?$/u, '')
  tag = tag.replace(/^[（(【\[「『"'“‘]+/u, '')
  tag = tag.replace(/[，。！？、；：,.!?;:）)】\]」』"'”’]+$/u, '')
  return tag
}

function extractHashtags(text) {
  const seen = new Set()
  const tags = []
  for (const match of String(text ?? '').matchAll(HASHTAG_TOKEN_PATTERN)) {
    const tag = cleanTagText(match[1] ?? '')
    if (!tag) continue
    const key = tag.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    tags.push(tag)
  }
  return tags
}

function stripHashtags(text) {
  return String(text ?? '')
    .replace(HASHTAG_TOKEN_PATTERN, '')
    .replace(/[ \t\u3000]{2,}/g, ' ')
    .replace(/[ \t\u3000]+\n/g, '\n')
    .replace(/\n[ \t\u3000]+/g, '\n')
    .trim()
    .replace(/^[|｜·•\-—:：,，、]+/u, '')
    .replace(/[|｜·•\-—:：,，、]+$/u, '')
    .trim()
}

function splitTextAndTags(text) {
  return { text: stripHashtags(text), tags: extractHashtags(text) }
}

function normalizeTags(tags) {
  const seen = new Set()
  const out = []
  for (const raw of tags) {
    const tag = cleanTagText(raw).slice(0, 20)
    if (!tag) continue
    const key = tag.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push(tag)
    if (out.length >= 10) break
  }
  return out
}

/** 从分享页 HTML 里提取标题、正文、作者、标签和配图 URL。 */
export function parseXhsHtml(html) {
  const text = html
    .replace(/\\u002F/gi, '/')
    .replace(/\\u0026/gi, '&')
    .replace(/\\\//g, '/')
    .replace(/&amp;/g, '&')

  const titleMatch = text.match(/"title":"((?:[^"\\]|\\.)*)"/)
  const descMatches = [...text.matchAll(/"desc":"((?:[^"\\]|\\.)*)"/g)]
  const authorMatch = text.match(/"user":\{"userId":"[^"]+","nickName":"((?:[^"\\]|\\.)*)"/)

  const htmlTitle = /<title>([^<]*)<\/title>/i.exec(html)
  const metaDesc = /<meta[^>]+name="description"[^>]+content="([^"]*)"/i.exec(html)

  const rawTitle = titleMatch
    ? decodeJsonString(titleMatch[1]).trim()
    : decodeHtmlEntities(htmlTitle?.[1] ?? '')
        .trim()
        .replace(/\s*-\s*小红书$/, '')
  const descCandidates = descMatches
    .map((match) => ({
      value: decodeJsonString(match[1]).trim(),
      index: match.index ?? 0,
    }))
    .filter((item) => item.value && !item.value.startsWith('作者声明'))
  const titleIndex = titleMatch?.index ?? -1
  const nearestDesc =
    titleIndex >= 0
      ? [...descCandidates].sort(
          (a, b) => Math.abs(a.index - titleIndex) - Math.abs(b.index - titleIndex),
        )[0]
      : [...descCandidates].sort((a, b) => b.value.length - a.value.length)[0]
  const rawDesc =
    nearestDesc?.value ??
    descMatches
      .map((match) => decodeJsonString(match[1]).trim())
      .find(Boolean) ??
    decodeHtmlEntities(metaDesc?.[1] ?? '').trim()
  const author = authorMatch ? decodeJsonString(authorMatch[1]).trim() : ''

  const titleParts = splitTextAndTags(rawTitle)
  const descParts = splitTextAndTags(rawDesc)
  const title = titleParts.text
  const desc = descParts.text
  const topicTags = []
  for (const match of text.matchAll(/"name":"([^"]{1,24})","type":"topic"/g)) {
    const tag = cleanTagText(match[1])
    if (tag) topicTags.push(tag)
  }
  const tags = normalizeTags([...topicTags, ...titleParts.tags, ...descParts.tags])

  // 图片 URL 有两种路径：老笔记带 notes_pre_post，新笔记直接用 fileId。
  // 统一从 imageList 窗口里取 h5 预览图，避免把推荐流和头像算进来。
  const imageListIndex = text.indexOf('"imageList":[')
  const imageScope = imageListIndex >= 0 ? text.slice(imageListIndex, imageListIndex + 200_000) : text

  const collectImageUrls = (source) => {
    const deduped = new Map()
    for (const match of source.matchAll(/"url":"(https?:\/\/[^"]+)"/g)) {
      const raw = match[1].trim()
      if (!raw.includes('xhscdn.com') || !raw.includes('!h5_1080jpg')) continue
      if (raw.includes('avatar')) continue

      const fileId = raw.split('!')[0].split('/').pop()
      if (!fileId || deduped.has(fileId)) continue
      deduped.set(fileId, raw)
    }
    return [...deduped.values()]
  }

  let imageUrls = collectImageUrls(imageScope)
  if (imageUrls.length === 0) imageUrls = collectImageUrls(text)

  return {
    title,
    desc,
    author,
    tags,
    imageUrls: imageUrls.slice(0, MAX_IMAGES),
  }
}

export async function fetchHtml(startUrl) {
  let current = assertAllowedUrl(startUrl).toString()

  for (let hop = 0; hop < 5; hop += 1) {
    const response = await fetch(current, {
      redirect: 'manual',
      headers: {
        'user-agent': MOBILE_UA,
        'accept-language': 'zh-CN,zh;q=0.9',
        accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        referer: 'https://www.xiaohongshu.com/',
      },
      signal: AbortSignal.timeout(20_000),
    })

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location')
      if (!location) throw new Error('小红书返回了空重定向')
      current = assertAllowedUrl(new URL(location, current).toString()).toString()
      continue
    }

    if (!response.ok) throw new Error(`小红书返回 HTTP ${response.status}`)
    const html = await readLimitedText(response, MAX_HTML_BYTES, '分享页内容过大')

    return { html, finalUrl: current }
  }

  throw new Error('重定向次数过多')
}

/** 直连读不到时，用 ego 浏览器带登录态再读一次。 */
function fetchHtmlWithEgo(url) {
  return new Promise((resolve, reject) => {
    const script = `
const task = await taskSpace("xhs-" + Date.now());
const page = task.page("p1");
await page.goto(${JSON.stringify(url)}, { timeout: 60000 });
await page.waitForTimeout(1200);
const target = await page.url();
const response = await page.fetch(target);
console.log("__XHS_HTML__" + JSON.stringify({ status: response.status, html: response.body }));
await task.finish({ keep: [] });
`

    const child = execFile(
      'ego-browser',
      ['nodejs'],
      { timeout: 90_000, maxBuffer: 6 * 1024 * 1024 },
      (error, stdout, stderr) => {
        if (error) {
          reject(new Error(`ego 读取失败：${(stderr || error.message).slice(0, 200)}`))
          return
        }

        // ego-browser 的 console.log 走 stderr，这里两路都找。
        const line = `${stdout}\n${stderr}`
          .split('\n')
          .reverse()
          .find((item) => item.startsWith('__XHS_HTML__'))
        if (!line) {
          reject(new Error('ego 没有返回页面内容'))
          return
        }

        try {
          resolve(JSON.parse(line.slice('__XHS_HTML__'.length)).html)
        } catch {
          reject(new Error('ego 返回内容解析失败'))
        }
      },
    )

    child.stdin?.end(script)
  })
}

export async function downloadImages(urls) {
  const results = await Promise.allSettled(
    urls.map(async (rawUrl) => {
      const url = rawUrl.replace(/^http:/, 'https:')
      const response = await fetchImage(url, {
        headers: {
          'user-agent': MOBILE_UA,
          referer:
            url.includes('douyinpic.com') || url.includes('douyin.com')
              ? 'https://www.douyin.com/'
              : 'https://www.xiaohongshu.com/',
          accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
        },
        signal: AbortSignal.timeout(20_000),
      })

      if (!response.ok) throw new Error(`配图 HTTP ${response.status}`)
      const buffer = await readLimited(response, MAX_IMAGE_BYTES, '配图过大')

      const headerType = (response.headers.get('content-type') ?? '').split(';')[0]
      const mime = headerType.startsWith('image/') ? headerType : 'image/jpeg'
      return `data:${mime};base64,${buffer.toString('base64')}`
    }),
  )

  return results
    .filter((item) => item.status === 'fulfilled')
    .map((item) => item.value)
}

function readCache(key) {
  const hit = cache.get(key)
  if (!hit) return null
  if (Date.now() > hit.expires) {
    cache.delete(key)
    cacheBytes -= hit.bytes
    return null
  }
  return hit.value
}

function writeCache(key, value) {
  const bytes = Buffer.byteLength(JSON.stringify(value), 'utf8')
  if (bytes > MAX_CACHE_BYTES) return
  if (cache.has(key)) {
    const previous = cache.get(key)
    cache.delete(key)
    if (previous) cacheBytes -= previous.bytes
  }
  while ((cache.size >= CACHE_LIMIT || cacheBytes + bytes > MAX_CACHE_BYTES) && cache.size > 0) {
    const oldest = cache.keys().next().value
    if (oldest === undefined) break
    const entry = cache.get(oldest)
    cache.delete(oldest)
    if (entry) cacheBytes -= entry.bytes
  }
  cache.set(key, { expires: Date.now() + CACHE_TTL, value, bytes })
  cacheBytes += bytes
}

export async function extractXhsNote(inputUrl) {
  const parsed = assertAllowedUrl(inputUrl)
  const key = parsed.toString()

  const cached = readCache(key)
  if (cached) return cached

  const running = inflight.get(key)
  if (running) return running

  const task = (async () => {
    let { html } = await fetchHtml(key)
    let note = parseXhsHtml(html)

    if (!note.title && note.imageUrls.length === 0) {
      const egoHtml = await fetchHtmlWithEgo(key)
      if (egoHtml) {
        html = egoHtml
        note = parseXhsHtml(html)
      }
    }

    if (!note.title && note.imageUrls.length === 0) {
      throw new Error('没有读到笔记内容，可能需要登录或链接已过期')
    }
    if (note.imageUrls.length === 0) {
      throw new Error('没有找到笔记配图，换一条图文笔记试试')
    }

    const images = await downloadImages(note.imageUrls)
    if (images.length === 0) throw new Error('配图下载失败，图片链接可能已过期，稍后重试')

    const result = {
      url: key,
      title: note.title,
      desc: note.desc,
      author: note.author,
      tags: note.tags,
      images,
    }

    writeCache(key, result)
    return result
  })()

  inflight.set(key, task)
  try {
    return await task
  } finally {
    inflight.delete(key)
  }
}

function sendJson(res, status, payload) {
  res.statusCode = status
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.setHeader('cache-control', 'no-store')
  res.end(JSON.stringify(payload))
}

/** connect 中间件：只处理 POST /api/xhs/extract。 */
export function xhsMiddleware(req, res, next) {
  const pathname = new URL(req.url ?? '/', 'http://127.0.0.1').pathname
  if (pathname !== '/api/xhs/extract') {
    next()
    return
  }

  if (req.method !== 'POST') {
    sendJson(res, 405, { error: '只支持 POST' })
    return
  }

  const denied = localRequestError(req, { requireJson: true })
  if (denied) {
    sendJson(res, denied.status, { error: denied.error })
    return
  }

  let body = ''
  let size = 0

  req.on('data', (chunk) => {
    size += chunk.length
    if (size > 8_192) {
      sendJson(res, 413, { error: '请求体过大' })
      req.destroy()
      return
    }
    body += chunk
  })

  req.on('end', async () => {
    try {
      const payload = JSON.parse(body || '{}')
      const link = typeof payload.url === 'string' ? payload.url.trim() : ''
      if (!link) throw new Error('缺少链接')

      const note = await extractXhsNote(link)
      sendJson(res, 200, note)
    } catch (error) {
      sendJson(res, 422, { error: error instanceof Error ? error.message : String(error) })
    }
  })
}
