/**
 * 给海豚 IP 头像加背景：保持角色造型不变，只替换白底。
 * 走本地 dev/preview 的 /api/relay 生图端点（/images/edits）。
 *
 * 用法：node scripts/ip-dolphin-avatar.mjs [--out 01-avatar-bg.png] [--prompt-file path]
 * 依赖：pnpm dev 已启动，且 .env 配好图片端点。
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const OUT_DIR = join(ROOT, 'artifacts', 'ip', 'dolphin', 'avatar')
const REF = join(ROOT, 'artifacts', 'ip', 'dolphin', 'replace', 'ref-dolphin.jpg')
const LOCAL_BASE = 'http://127.0.0.1:5173/api/relay/v1'

const args = process.argv.slice(2)
const value = (name) => {
  const index = args.indexOf(`--${name}`)
  return index >= 0 ? args[index + 1] : undefined
}
const OUT_NAME = value('out') ?? '01-avatar-bg.png'
const OUT_DIR_ARG = value('dir')
const SIZE = value('size') ?? '1024x1024'
const PROMPT_FILE = value('prompt-file')

async function readEnv() {
  const raw = await readFile(join(ROOT, '.env'), 'utf8')
  const map = {}
  for (const line of raw.split('\n')) {
    const match = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line)
    if (!match) continue
    map[match[1]] = match[2].replace(/^["']|["']$/g, '')
  }
  return map
}

const ENV = await readEnv()
const MODEL = ENV.VITE_DEFAULT_MODEL?.trim() || 'gpt-image-2.6'
const BASE_URL = (ENV.VITE_DEFAULT_BASE_URL ?? '/api/relay/v1').trim()
const ENDPOINT = BASE_URL.startsWith('http')
  ? BASE_URL
  : `${LOCAL_BASE.replace(/\/api\/relay\/v1$/, '')}${BASE_URL}`

let PROMPT = [
  'Edit the reference image: keep the chibi blue dolphin character completely unchanged — same pose (one flipper raised waving, the other bent at chest, one foot forward), same sky-blue body with glossy highlights, white lower face/chest/belly, big dark-navy eyes with double white highlights, pink cheek blush, open smiling mouth with pink tongue, dorsal fin on the upper back of the head, white diaper with light-blue tabs and tiny blue dolphin/star/wave print, two-lobed tail fluke, dark-blue outlines, same proportions and expression.',
  'Only replace the plain white background with a soft gradient background: warm creamy pale yellow at the top transitioning to very light sky blue at the bottom, with a few translucent white bubbles and subtle soft water-wave light spots placed around the edges and corners, not covering the face or body. Keep the soft ground shadow under the feet.',
  'Clean, minimal, uncluttered background that makes the blue character pop. Centered 1:1 square avatar composition, character occupies about 75% of the frame, generous safe margin around the head and dorsal fin for circular cropping.',
  'No text, no logo, no extra objects, no watermark, no border, no new accessories.',
].join('\n\n')

if (PROMPT_FILE) PROMPT = (await readFile(resolve(PROMPT_FILE), 'utf8')).trim()

function dataUrlToBuffer(dataUrl) {
  const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl
  return Buffer.from(base64, 'base64')
}

async function* sseEvents(body) {
  const decoder = new TextDecoder()
  let buffer = ''
  let dataLines = []
  let eventName = null

  const flush = function* () {
    if (dataLines.length > 0) {
      yield { event: eventName, data: dataLines.join('\n') }
      dataLines = []
    }
    eventName = null
  }

  const handleLine = function* (line) {
    if (line === '') {
      yield* flush()
      return
    }
    if (line.startsWith(':')) return
    const colon = line.indexOf(':')
    const field = colon === -1 ? line : line.slice(0, colon)
    let value = colon === -1 ? '' : line.slice(colon + 1)
    if (value.startsWith(' ')) value = value.slice(1)
    if (field === 'data') dataLines.push(value)
    else if (field === 'event') eventName = value
  }

  for await (const chunk of body) {
    buffer += decoder.decode(chunk, { stream: true })
    let index = buffer.indexOf('\n')
    while (index !== -1) {
      let line = buffer.slice(0, index)
      buffer = buffer.slice(index + 1)
      if (line.endsWith('\r')) line = line.slice(0, -1)
      yield* handleLine(line)
      index = buffer.indexOf('\n')
    }
  }

  buffer += decoder.decode()
  if (buffer.length > 0) yield* handleLine(buffer.endsWith('\r') ? buffer.slice(0, -1) : buffer)
  yield* flush()
}

function collectedImages(payload) {
  const type = payload.type ?? payload.object ?? ''
  const items = []
  if (typeof payload.b64_json === 'string' || typeof payload.url === 'string') items.push(payload)
  if (Array.isArray(payload.data)) {
    for (const item of payload.data) {
      if (item && (typeof item.b64_json === 'string' || typeof item.url === 'string')) items.push(item)
    }
  }
  const result = payload.result
  if (result && (typeof result.b64_json === 'string' || typeof result.url === 'string')) items.push(result)
  return type.endsWith('.completed') || items.length > 0 ? items : []
}

async function requestImage() {
  const form = new FormData()
  const fields = {
    model: MODEL,
    prompt: PROMPT,
    stream: true,
    n: 1,
    size: SIZE,
    quality: 'high',
    output_format: 'png',
    partial_images: 0,
    input_fidelity: 'high',
  }
  for (const [key, val] of Object.entries(fields)) form.append(key, String(val))
  const buffer = await readFile(REF)
  form.append('image[]', new Blob([buffer], { type: 'image/jpeg' }), basename(REF))

  const url = `${ENDPOINT}/images/edits`
  console.log(`[avatar] POST ${url} model=${MODEL} ref=${basename(REF)}`)
  const response = await fetch(url, {
    method: 'POST',
    body: form,
    signal: AbortSignal.timeout(10 * 60 * 1000),
    headers: { Accept: 'text/event-stream' },
  })

  if (!response.ok) {
    const text = await response.text().catch(() => '')
    throw new Error(`HTTP ${response.status}: ${text.replace(/\s+/g, ' ').slice(0, 500)}`)
  }

  const contentType = response.headers.get('content-type') ?? ''
  if (contentType.includes('application/json')) {
    const payload = await response.json()
    const items = collectedImages(payload)
    if (items.length === 0) throw new Error(`端点没有返回图片：${JSON.stringify(payload).slice(0, 500)}`)
    return items[0]
  }

  for await (const message of sseEvents(response.body)) {
    const data = message.data.trim()
    if (!data || data === '[DONE]') continue
    let payload
    try {
      payload = JSON.parse(data)
    } catch {
      continue
    }
    const errorText = payload?.error?.message ?? payload?.message
    if (errorText && (payload?.error || message.event === 'error')) {
      throw new Error(String(errorText).slice(0, 500))
    }
    const items = collectedImages(payload)
    if (items.length > 0) return items[0]
  }
  throw new Error('流结束但没有收到最终图片')
}

async function saveImage(item, target) {
  if (item.b64_json) {
    const buffer = dataUrlToBuffer(item.b64_json)
    await writeFile(target, buffer)
    return buffer.length
  }
  if (item.url) {
    const response = await fetch(item.url, { signal: AbortSignal.timeout(120_000) })
    if (!response.ok) throw new Error(`下载图片失败 HTTP ${response.status}`)
    const buffer = Buffer.from(await response.arrayBuffer())
    await writeFile(target, buffer)
    return buffer.length
  }
  throw new Error('图片既没有 b64_json 也没有 url')
}

const TARGET_DIR = OUT_DIR_ARG ? resolve(ROOT, OUT_DIR_ARG) : OUT_DIR
await mkdir(TARGET_DIR, { recursive: true })
const target = join(TARGET_DIR, OUT_NAME)
const started = Date.now()
const item = await requestImage()
const bytes = await saveImage(item, target)
console.log(`[avatar] saved ${target} (${(bytes / 1024).toFixed(0)} KB, ${((Date.now() - started) / 1000).toFixed(1)}s)`)
