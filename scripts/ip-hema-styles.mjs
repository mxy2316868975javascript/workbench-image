/**
 * 小河马 IP 风格探索生成器。
 * 输出 8 个方向的单角色样图，用于挑选画风与造型，不写入角色卡。
 *
 * 用法：
 *   node scripts/ip-hema-styles.mjs                 # 生成全部（已有文件跳过）
 *   node scripts/ip-hema-styles.mjs --only flat,clay
 *   node scripts/ip-hema-styles.mjs --force         # 覆盖重生成
 *   node scripts/ip-hema-styles.mjs --quality high  # 覆盖画质
 *
 * 依赖：pnpm dev 或 pnpm preview 已启动，且 .env 配好图片端点。
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const OUT = join(ROOT, 'artifacts', 'ip', 'hema', 'styles')
const LOCAL_BASE = 'http://127.0.0.1:5173/api/relay/v1'

const args = process.argv.slice(2)
const flag = (name) => args.includes(`--${name}`)
const value = (name) => {
  const index = args.indexOf(`--${name}`)
  return index >= 0 ? args[index + 1] : undefined
}
const FORCE = flag('force')
const ONLY = (value('only') ?? '')
  .split(',')
  .map((item) => item.trim())
  .filter(Boolean)
const QUALITY = value('quality') ?? 'high'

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

const NO_TEXT =
  'No text, no letters, no numbers, no captions, no labels, no watermark, no signature, no logo, no border, no extra limbs, no deformed hands, no second character.'

export const STYLE_VARIANTS = [
  {
    id: 'watercolor',
    name: '暖水彩绘本',
    note: '奶油纸底、软棕描边、低饱和暖色，最接近参考 UP 的原画风',
    file: '1-watercolor.png',
    prompt: [
      'Warm hand-painted Chinese picture-book illustration for a chibi comic IP. Soft watercolor and colored-pencil texture on cream paper, warm dark-brown hand-drawn line art with gentle tapered strokes, softly blended flat washes with subtle rice-paper grain, low-saturation cozy palette of cream, warm gray, dusty pink and sage green, soft warm daylight.',
      'An original chibi baby hippo named Xiao Hema, full-body three-quarter standing pose, about 2.5 heads tall, big round head and plump pear-shaped body, wide rounded hippo muzzle with two tiny nostrils, small round ears, tiny dark-brown dot eyes, oval rosy-pink cheeks, three tiny hair tufts on top tied with a cream band, warm gray-lavender skin with a pale cream belly, short stubby limbs, wearing a soft cream knit scarf, gentle sleepy smile.',
      'Plain warm cream paper background with a soft vignette, centered, generous margin, full body visible.',
      NO_TEXT,
      '1:1 square.',
    ].join('\n\n'),
  },
  {
    id: 'flat',
    name: '扁平贴纸',
    note: '粗描边、纯色块、简化五官，适合头像和表情包',
    file: '2-flat.png',
    prompt: [
      'Cute flat vector sticker illustration, clean bold dark-brown outlines, solid pastel color blocks with no gradients, minimal shapes, playful kawaii style, simple soft shadow, white sticker-like cutout feel on a cream background.',
      'An original chibi baby hippo named Xiao Hema, about 2 heads tall, bean-shaped round body, oversized round head, wide beige hippo muzzle with two tiny nostril dots, small round ears, tiny black dot eyes, pink oval cheeks, happy simple smile, a tiny white daisy hair clip on one ear, soft blue-gray body with butter-yellow belly, stubby arms and feet, holding a tiny yellow cup, centered full body.',
      'Plain pale cream background, clean layout, lots of margin.',
      NO_TEXT,
      '1:1 square.',
    ].join('\n\n'),
  },
  {
    id: 'clay',
    name: '3D 黏土玩具',
    note: '哑光黏土 / 软胶摆件质感，圆润立体，适合做 IP 吉祥物',
    file: '3-clay.png',
    prompt: [
      'A cute 3D clay toy character render, matte soft vinyl and polymer clay texture, rounded sculpted forms, soft studio lighting with gentle shadows, shallow depth of field, warm cream seamless backdrop, collectible designer toy photography.',
      'An original chibi baby hippo named Xiao Hema, plump pear-shaped body, big round head, wide rounded hippo muzzle with two sculpted nostrils, small round ears, glossy dark-brown bead eyes, soft pink painted cheeks, three small sculpted hair tufts tied with a cream band, pastel blue-gray skin with a cream belly, short stubby arms and legs, wearing a chunky cream knit scarf, friendly gentle smile, standing full body, centered.',
      'Plain warm cream studio background with soft shadow under the feet, full body visible, generous margin.',
      NO_TEXT,
      '1:1 square.',
    ].join('\n\n'),
  },
  {
    id: 'crayon',
    name: '蜡笔彩铅',
    note: '粗糙蜡笔颗粒、手抖线条、暖橘复古色，童趣绘本感',
    file: '4-crayon.png',
    prompt: [
      'Playful hand-drawn crayon and colored pencil illustration, visible waxy grain and loose sketchy strokes, wobbly warm-brown line art, textured craft paper, retro 1970s children’s book palette of burnt orange, butter yellow, sage green and cream, flat coloring with rough edges.',
      'An original chibi baby hippo named Xiao Hema, full body standing, about 2.5 heads tall, chubby round body, big head, wide rounded hippo muzzle with two tiny nostrils, small round ears, tiny dot eyes, big rosy cheeks, three scribbly hair tufts, warm taupe-gray skin with a peach belly, wearing a little green bandana around the neck, happy gentle smile, arms slightly out.',
      'Plain textured cream paper background, centered, full body visible, generous margin.',
      NO_TEXT,
      '1:1 square.',
    ].join('\n\n'),
  },
  {
    id: 'ink',
    name: '水墨国风',
    note: '淡墨晕染、宣纸质感、一点朱红，安静治愈',
    file: '5-ink.png',
    prompt: [
      'Chinese ink-wash illustration for a chibi character, soft diluted gray ink washes with wet edges on warm rice paper, minimal expressive brush lines, a single vermilion red accent, generous negative space, quiet gentle mood.',
      'An original chibi baby hippo named Xiao Hema, full body standing, about 2.5 heads tall, plump rounded body, big round head, wide hippo muzzle with two tiny nostrils, small round ears, tiny ink-dot eyes, faint blush, three little hair tufts, soft ink-gray skin with a pale rice-paper belly, wearing a small vermilion red scarf, holding a little lotus leaf like a tiny umbrella, calm gentle smile.',
      'Plain warm rice-paper background with light ink wash texture, centered, full body visible, generous margin.',
      NO_TEXT,
      '1:1 square.',
    ].join('\n\n'),
  },
  {
    id: 'plush',
    name: '毛绒玩偶',
    note: '毛毡 / 短毛绒材质、手缝线迹、纽扣眼，温暖玩具感',
    file: '6-plush.png',
    prompt: [
      'A handmade plush toy hippo photographed in soft studio light, fuzzy minky fabric and felt details, visible hand-stitched seams, button eyes, soft stuffing shapes, cozy handcrafted look, warm neutral background, macro fabric texture.',
      'An original plush baby hippo named Xiao Hema, sitting slightly angled to the camera, round plump body, big round head, wide felt hippo muzzle with two embroidered nostrils, small felt round ears, two dark button eyes, pink felt cheeks, three yarn hair tufts tied with a cream ribbon, dusty blue-gray plush fabric with a cream belly, tiny stubby arms and legs, wearing a sage-green knitted scarf, sweet gentle smile.',
      'Plain warm beige studio backdrop, soft even lighting, full toy visible, centered, generous margin.',
      NO_TEXT,
      '1:1 square.',
    ].join('\n\n'),
  },
  {
    id: 'doodle',
    name: '手账涂鸦',
    note: '马克笔手绘、随性线条、小星星装饰，轻松搞笑',
    file: '7-doodle.png',
    prompt: [
      'Loose hand-drawn doodle illustration in a journal sketchbook style, energetic marker and ink lines on off-white paper, imperfect wobbly strokes, flat bright accents of coral pink, sky blue and butter yellow, tiny hand-drawn stars, sparkles and dots around the character, playful and casual.',
      'An original chibi baby hippo named Xiao Hema, about 2 heads tall, round bean body, big round head, wide hippo muzzle with two tiny nostrils, small round ears, big shiny dot eyes, rosy cheeks, a tiny tuft of hair with a blue star clip, periwinkle-gray body with a cream belly, wearing tiny round glasses and a small crossbody satchel, waving one stubby arm with an open happy smile.',
      'Clean off-white sketchbook paper background, centered character with a few doodle stars, full body visible.',
      NO_TEXT,
      '1:1 square.',
    ].join('\n\n'),
  },
  {
    id: 'anime',
    name: '日系软萌',
    note: '赛璐璐平涂、高光眼睛、蝴蝶结，精致二次元萌系',
    file: '8-anime.png',
    prompt: [
      'Soft Japanese chibi anime illustration, clean warm-brown line art, soft cel shading with gentle airbrushed highlights, pastel palette, luminous gentle eyes, cozy slice-of-life mood, delicate sparkles, cream paper-like background.',
      'An original chibi baby hippo named Xiao Hema, full body standing, about 2.5 heads tall, round head and plump body, wide hippo muzzle with two tiny nostrils, small round ears, big glossy dark-brown anime eyes with white highlights, soft pink blush, three fluffy hair tufts with a tiny pastel-yellow ribbon bow, lavender-gray skin with a cream belly, wearing a fluffy cream cardigan and a pale pink scarf, shy sweet smile, holding a small daisy.',
      'Plain soft cream background with a subtle warm radial glow, centered, full body visible, generous margin.',
      NO_TEXT,
      '1:1 square.',
    ].join('\n\n'),
  },
]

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

async function requestImage(variant) {
  const fields = {
    model: MODEL,
    prompt: variant.prompt,
    stream: true,
    n: 1,
    size: '1024x1024',
    quality: QUALITY,
    output_format: 'png',
    partial_images: 0,
  }
  const response = await fetch(`${ENDPOINT}/images/generations`, {
    method: 'POST',
    body: JSON.stringify(fields),
    signal: AbortSignal.timeout(10 * 60 * 1000),
    headers: { Accept: 'text/event-stream', 'Content-Type': 'application/json' },
  })

  if (!response.ok) {
    const text = await response.text().catch(() => '')
    throw new Error(`HTTP ${response.status}: ${text.replace(/\s+/g, ' ').slice(0, 300)}`)
  }

  const contentType = response.headers.get('content-type') ?? ''
  if (contentType.includes('application/json')) {
    const payload = await response.json()
    const items = collectedImages(payload)
    if (items.length === 0) throw new Error(`端点没有返回图片：${JSON.stringify(payload).slice(0, 300)}`)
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
      throw new Error(String(errorText).slice(0, 300))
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

async function runVariant(variant) {
  const started = Date.now()
  let lastError
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      const item = await requestImage(variant)
      const bytes = await saveImage(item, join(OUT, variant.file))
      return {
        id: variant.id,
        name: variant.name,
        note: variant.note,
        file: variant.file,
        size: '1024x1024',
        quality: QUALITY,
        prompt: variant.prompt,
        revisedPrompt: item.revised_prompt ?? null,
        bytes,
        elapsedMs: Date.now() - started,
      }
    } catch (error) {
      lastError = error
      if (attempt < 2) {
        console.warn(`  ${variant.id} 第 ${attempt} 次失败，3 秒后重试：${error.message}`)
        await new Promise((resolve) => setTimeout(resolve, 3000))
      }
    }
  }
  throw lastError
}

async function main() {
  if (!existsSync(join(ROOT, '.env'))) throw new Error('缺少 .env')
  await mkdir(OUT, { recursive: true })

  const manifestPath = join(OUT, 'manifest.json')
  let manifest = []
  if (existsSync(manifestPath) && !FORCE) {
    manifest = JSON.parse(await readFile(manifestPath, 'utf8')).items ?? []
  }

  const targets = STYLE_VARIANTS.filter((variant) => ONLY.length === 0 || ONLY.includes(variant.id))
  if (targets.length === 0) throw new Error(`--only 没有匹配的风格：${ONLY.join(',')}`)

  console.log(`端点 ${ENDPOINT} · 模型 ${MODEL} · 画质 ${QUALITY} · ${targets.length} 个风格`)

  for (const variant of targets) {
    const target = join(OUT, variant.file)
    const existing = manifest.find((entry) => entry.id === variant.id)
    if (!FORCE && existsSync(target) && existing?.bytes > 0) {
      console.log(`跳过 ${variant.file}（已存在，${existing.bytes} bytes）`)
      continue
    }
    console.log(`\n生成 ${variant.file}：${variant.name}`)
    const entry = await runVariant(variant)
    manifest = manifest.filter((item) => item.id !== variant.id)
    manifest.push(entry)
    manifest.sort((a, b) => STYLE_VARIANTS.findIndex((v) => v.id === a.id) - STYLE_VARIANTS.findIndex((v) => v.id === b.id))
    await writeFile(manifestPath, JSON.stringify({ model: MODEL, quality: QUALITY, items: manifest }, null, 2))
    console.log(`完成 ${variant.file} · ${Math.round(entry.bytes / 1024)} KB · ${Math.round(entry.elapsedMs / 1000)}s`)
  }

  console.log(`\n清单 ${manifestPath}`)
}

await main()
