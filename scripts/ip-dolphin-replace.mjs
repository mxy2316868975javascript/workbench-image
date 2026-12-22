/**
 * 一次性脚本：把双格漫画里的老奶奶替换成蓝色海豚 IP。
 * 走本地 dev/preview 的 /api/relay 生图端点（/images/edits）。
 *
 * 用法：node scripts/ip-dolphin-replace.mjs [--out 01-comic-replace.png]
 * 依赖：pnpm dev 已启动，且 .env 配好图片端点。
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const OUT_DIR = join(ROOT, 'artifacts', 'ip', 'dolphin', 'replace')
const LOCAL_BASE = 'http://127.0.0.1:5173/api/relay/v1'

const args = process.argv.slice(2)
const value = (name) => {
  const index = args.indexOf(`--${name}`)
  return index >= 0 ? args[index + 1] : undefined
}
const OUT_NAME = value('out') ?? '01-comic-replace.png'
const COMIC_FILE = value('comic') ?? join(OUT_DIR, 'input-comic.jpg')
const PROMPT_FILE = value('prompt-file')
const SIZE = value('size') ?? '1152x1536'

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
  'You are editing the FIRST reference image (a two-panel Chinese comic). The SECOND reference image is the character to insert: Xiao Haitun, a chibi blue baby dolphin mascot.',
  '',
  'Task: replace the old woman character in BOTH panels with the chibi blue dolphin character from the second reference image. Keep everything else in the first image identical: the vertical two-panel comic layout, rounded black panel borders, warm off-white paper background, vintage hand-drawn Chinese illustration style, composition, camera angle, furniture and props, and all Chinese text.',
  '',
  'Panel 1 (top): keep the exact headline text "不过度努力，不期待认可。" at the top in the same bold dark-brown brush calligraphy style. Replace the old woman with the blue dolphin sitting in the wooden chair with both flippers tucked behind its head, eyes closed in a relaxed happy smile, leaning back at the desk facing the laptop. Keep the laptop with the yellow crescent moon sticker, the sleeping white rabbit with a yellow crescent mark on its head, the steaming green teacup on a wooden coaster, stacked books, papers with a binder clip, pen holder, potted green plant, wooden lattice window, and the small puff cloud near the head.',
  '',
  'Panel 2 (bottom): keep the exact Chinese text "别人说啥别往心里去，" on the first line and "别太当回事儿。" on the second line, same bold brush calligraphy style and colors. Replace the old woman with the blue dolphin sitting in the floral armchair, eyes closed smiling contentedly, one flipper holding a small teacup, the other flipper resting on the sleeping white rabbit on its lap. Keep the blue-and-white floral teapot on the side table, the two scribble speech bubbles on the left and two on the right, and the potted pink flowering plant on the wooden stand at right.',
  '',
  'Character details (must match the second reference image exactly): chibi anthropomorphic baby dolphin about 2 heads tall, big round head, glossy sky-blue body, white lower face, chin, chest and belly, big dark-navy eyes (closed as happy curved lines in these poses), soft coral-pink cheek blush, a rounded blue dorsal fin on top/back of head, short flipper arms with NO fingers, short blue legs, white diaper with light-blue side tabs and a tiny blue dolphin print on the front, blue two-lobed tail fluke. Dark-blue clean outlines, smooth soft shading, glossy highlights, rendered in the same warm hand-drawn picture-book style as the comic.',
  '',
  'Constraints: NO old woman, no human face, no human hair, no human hands, no human skin anywhere. Do not add, remove, or alter any Chinese text. Do not add watermarks, captions, black bars, or screenshot UI. Keep the exact 3:4 vertical composition and all props in the same positions.',
].join('\n')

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

async function requestImage(refFiles) {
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
  for (const [index, file] of refFiles.entries()) {
    const buffer = await readFile(file)
    const mime = file.toLowerCase().endsWith('.png') ? 'image/png' : 'image/jpeg'
    form.append('image[]', new Blob([buffer], { type: mime }), basename(file) || `ref-${index}.jpg`)
  }

  const url = `${ENDPOINT}/images/edits`
  console.log(`[replace] POST ${url} model=${MODEL} refs=${refFiles.map((f) => basename(f)).join(', ')}`)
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

await mkdir(OUT_DIR, { recursive: true })
const refFiles = [resolve(COMIC_FILE), join(OUT_DIR, 'ref-dolphin.jpg')]
const target = join(OUT_DIR, OUT_NAME)
const started = Date.now()
const item = await requestImage(refFiles)
const bytes = await saveImage(item, target)
console.log(`[replace] saved ${target} (${(bytes / 1024).toFixed(0)} KB, ${((Date.now() - started) / 1000).toFixed(1)}s)`)
