/**
 * 小红书好物分享双版本生成器（一次性交付脚本，先不接页面）。
 *
 * - 版本 A（帖 1 风格）：3 张 3:4 实拍感护肤好物图，图片端点纯文生图，无排版文字。
 * - 版本 B（帖 2 风格）：4 张 3:4 图文套图，两种文字卡版式：
 *   ① 手持产品底图 + 程序叠加绿色色块标题与右侧正文；
 *   ② 纯棕底白色中文标题/正文 + 中间嵌产品图 + 右下角收尾。
 * 文案（标题/正文/标签/卡片文字）由文本模型生成，卡片文字用 Canvas 程序排版，不让图片模型写中文。
 *
 * 用法：
 *   pnpm dev                                  # 先启动本地代理（/api/relay、/api/relay-text）
 *   node scripts/goods-share.mjs              # 生成两个版本（已完成的图跳过）
 *   node scripts/goods-share.mjs --version a  # 只生成版本 A
 *   node scripts/goods-share.mjs --only b-solid-card   # 重生成指定图
 *   node scripts/goods-share.mjs --force      # 全部重新生成（含文案）
 *
 * 端口被占用时可指定：WORKBENCH_DEV_URL=http://127.0.0.1:5177 node scripts/goods-share.mjs
 *
 * 产物：artifacts/goods/version-a/、artifacts/goods/version-b/ 与汇总页 index.html。
 */
import { existsSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createCanvas, GlobalFonts, loadImage } from '@napi-rs/canvas'
import {
  coverRect,
  extractJsonObject,
  fitFontSize,
  normalizeCopyA,
  normalizeCopyB,
  wrapLines,
} from './goods-share-lib.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const OUT = join(ROOT, 'artifacts', 'goods')
const LOCAL_ORIGIN = (process.env.WORKBENCH_DEV_URL || 'http://127.0.0.1:5173').replace(/\/$/, '')
const WIDTH = 1080
const HEIGHT = 1440
const REQUEST_SIZE = '1152x1536'

const args = process.argv.slice(2)
const flag = (name) => args.includes(`--${name}`)
const value = (name) => {
  const index = args.indexOf(`--${name}`)
  return index >= 0 ? args[index + 1] : undefined
}
const FORCE = flag('force')
const QUALITY = value('quality') ?? 'high'
const ONLY = (value('only') ?? '')
  .split(',')
  .map((item) => item.trim())
  .filter(Boolean)
const VERSIONS = (value('version') ?? 'a,b')
  .split(',')
  .map((item) => item.trim())
  .filter((item) => item === 'a' || item === 'b')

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
const IMAGE_BASE = (ENV.VITE_DEFAULT_BASE_URL ?? '/api/relay/v1').trim()
const IMAGE_ENDPOINT = IMAGE_BASE.startsWith('http') ? IMAGE_BASE : `${LOCAL_ORIGIN}${IMAGE_BASE}`
const IMAGE_MODEL = ENV.VITE_DEFAULT_MODEL?.trim() || 'gpt-image-2.6'
const TEXT_BASE = (ENV.VITE_TEXT_BASE_URL ?? '/api/relay-text/v1').trim()
const TEXT_ENDPOINT = TEXT_BASE.startsWith('http') ? TEXT_BASE : `${LOCAL_ORIGIN}${TEXT_BASE}`
const TEXT_MODEL = ENV.VITE_TEXT_MODEL?.trim() || 'deepseek-v4.1-flash'

const FONT_CANDIDATES = ['PingFang SC', 'Hiragino Sans GB', 'Heiti SC', 'Songti SC']
const AVAILABLE_FAMILIES = new Set(GlobalFonts.families.map((item) => item.family))
const CJK_FONT = FONT_CANDIDATES.find((name) => AVAILABLE_FAMILIES.has(name))
if (!CJK_FONT) throw new Error(`未找到可用的中文字体（尝试：${FONT_CANDIDATES.join(' / ')}）`)

function setFont(context, { weight = 'normal', size }) {
  context.font = `${weight} ${size}px "${CJK_FONT}", "Apple Color Emoji", sans-serif`
}

function measureWith(context) {
  return (text, size) => {
    setFont(context, { size })
    return context.measureText(text).width
  }
}

function measureBoldWith(context) {
  return (text, size) => {
    setFont(context, { weight: 'bold', size })
    return context.measureText(text).width
  }
}

const PHOTO_STYLE =
  'Candid amateur smartphone photo shot on an iPhone, vertical 3:4, everyday snapshot aesthetic, natural indoor lighting, realistic skin texture, slight grain, unposed, not a professional studio shoot, not an advertisement.'
const NO_TEXT =
  'No text, no letters, no numbers, no logos, no brand names, no labels, no watermark, no signature, no UI, no borders.'
const NO_HANDS =
  'Natural hand anatomy with exactly five fingers, natural nails and skin; no extra fingers, no fused fingers, no deformed hands.'

const COPY_PROMPTS = {
  a: {
    system:
      '你是小红书护肤好物分享博主，写真实、口语化、有生活感的笔记文案。只输出一个 JSON 对象，不要 markdown 代码块之外的说明。',
    user: [
      '请为一篇“梳妆台 C 位精华”小红书好物笔记写文案。',
      '产品设定：一位女生试过很多精华后，固定留下两瓶放在化妆台 C 位：',
      '- 左瓶：磨砂玻璃瓶配古铜金盖，品牌名固定为「雾汀」；',
      '- 右瓶：透明长方玻璃瓶配黑盖，品牌名固定为「屿澄」。',
      '输出 JSON 字段：',
      '- brandLeft：固定输出「雾汀」；',
      '- brandRight：固定输出「屿澄」；',
      '- title：标题，20 个汉字以内，口语化带一点情绪，可带品牌名；',
      '- paragraphs：2-3 个短段落，正文总字数 120-220 字，可带 1-2 个 emoji，自然提到「雾汀」「屿澄」各至少一次，第一段写出“各种精华用了一通，最后还是留下这两瓶”的感受；',
      '- tags：4-8 个小红书标签，不带 # 号，可包含品牌标签。',
      '不要出现其他真实品牌名，不要夸张功效承诺，不要 AI 腔。',
    ].join('\n'),
  },
  b: {
    system:
      '你是小红书护肤好物分享博主，写真实、口语化、有生活感的图文笔记文案。只输出一个 JSON 对象，不要 markdown 代码块之外的说明。',
    user: [
      '请为一篇“敏感肌抗老面霜”小红书图文笔记写文案。',
      '产品设定：品牌名固定为「岚栖」，产品是「岚栖紧致舒缓霜」——一罐深绿色玻璃罐身配拉丝金盖的面霜，温和、主打紧致舒缓和抗老；放在木桌的米色托盘里，旁边有金色刮痧板和白色兰花；日常薄涂，冬天叠加精华油厚敷。',
      '输出 JSON 字段：',
      '- brand：固定输出「岚栖」；',
      '- productName：固定输出「岚栖紧致舒缓霜」；',
      '- cardTitle：图 2 绿色色块里的标题，固定输出「岚栖紧致舒缓霜」，8 个字以内；',
      '- cardLines：图 2 右侧的短行正文，字符串数组，8-12 行，每行 6-12 个字，分 3 组、组与组之间用空字符串 "" 隔开，每组讲一个意思，行尾不带标点；',
      '- solidTitle：图 3 纯色卡片顶部标题，以 ❤️ 开头，模仿「既是……也是……～！」的句式，20-28 个字，口语化；',
      '- solidParagraphs：图 3 纯色卡片正文，字符串数组，2-3 行，每行 15-25 个字；',
      '- solidFooter：图 3 右下角收尾文案，2 行字符串数组，第一行 6-10 个字，第二行 12-20 个字；',
      '- title：小红书笔记标题，20 个字以内，提到「岚栖」或「岚栖紧致舒缓霜」；',
      '- paragraphs：2-3 个正文段落，总字数 180-300 字，可带 emoji，自然提到品牌「岚栖」和产品名；',
      '- tags：4-8 个标签，不带 # 号，可包含品牌标签。',
      '不要出现其他真实品牌名，不要虚构具体成分认证或数据，不要 AI 腔。',
    ].join('\n'),
  },
}

const SHOTS = [
  {
    id: 'a-cover',
    version: 'a',
    file: '01-cover.png',
    purpose: '封面：手持两瓶精华',
    prompt: [
      PHOTO_STYLE,
      "A woman's hand with natural short rose-pink nails and a clear crystal beaded bracelet holds two tall unbranded skincare serum bottles upright side by side in front of the camera: on the left a tall frosted glass bottle with a matte bronze-gold cylindrical cap, on the right a tall clear rectangular glass bottle with a glossy black cap. Both bottles are completely blank and unlabeled.",
      'Background left to right: on the left a small lit candle in a clear glass holder with a dark red base standing on a light wood shelf; behind the bottles a beige pump bottle and two white squeeze tubes softly out of focus; on the far right a tall white cardboard box on the shelf; below the hand at bottom-right a black oval makeup mirror base with a thin pink rim sitting on the wooden vanity; white wall behind, warm amber candle light.',
      'Camera at chest height with a slight downward tilt, hand enters from bottom-left, bottles centered and sharp.',
      NO_TEXT,
      NO_HANDS,
    ].join(' '),
  },
  {
    id: 'a-single',
    version: 'a',
    file: '02-single.png',
    purpose: '单瓶仰拍',
    prompt: [
      PHOTO_STYLE,
      "Low-angle photo looking up: a woman's hand with natural pink nails holds a tall clear rectangular glass serum bottle with a glossy black cap and pale golden serum inside, tilted slightly to the right, the bottle completely blank and unlabeled.",
      'Behind it a plain white bedroom ceiling with a round warm ceiling lamp glowing just right of the bottle top and a soft halo; bottom-left corner shows a light wood wardrobe top with a dark navy folded cloth; warm evening indoor light, soft lens flare, slight motion blur, candid snapshot.',
      NO_TEXT,
      NO_HANDS,
    ].join(' '),
  },
  {
    id: 'a-scene',
    version: 'a',
    file: '03-scene.png',
    purpose: '梳妆台近景手持',
    prompt: [
      PHOTO_STYLE,
      "Close-up candid photo: a woman's hand with natural rosy nails and a white knit sweater cuff holds a tall frosted glass serum bottle with a matte bronze-gold cap, completely blank and unlabeled, centered in front of a warm-lit wooden vanity table.",
      'Left background: a lit candle in a clear glass jar. Behind the bottle: two plain white squeeze tubes and a pale bottle on a wooden shelf, softly blurred. Bottom-right: a black oval makeup mirror base with a thin pink rim. White wall behind, warm golden lamp light, shallow depth of field.',
      NO_TEXT,
      NO_HANDS,
    ].join(' '),
  },
  {
    id: 'b-flatlay',
    version: 'b',
    file: '01-flatlay.png',
    purpose: '俯拍托盘静物',
    prompt: [
      'Top-down flat lay candid smartphone photo, vertical 3:4, on a dark walnut wood desk: in the center a square cream linen tray with raised edges.',
      'Inside the tray: upper-left a deep forest-green rounded-square glass cream jar with a brushed gold dome lid, lower-right a plain white round cream jar with a flat white lid, both completely blank and unlabeled; on the left inside the tray a polished gold Y-shaped gua sha massage tool with two rounded ends.',
      'At top-right a sprig of white orchids lies across the tray corner; at top-left a light wood slatted box; at top-right corner a round wooden tray; at bottom-left a hand in a pale blue ribbed knit sleeve enters the frame.',
      'Soft bright natural daylight from above, gentle shadows, realistic everyday photography with slight imperfections.',
      NO_TEXT,
    ].join(' '),
  },
  {
    id: 'b-handheld-text',
    version: 'b',
    file: '02-photo-text.png',
    purpose: '手持面霜 + 绿色色块标题卡',
    card: 'photo-text',
    prompt: [
      PHOTO_STYLE,
      "A woman's hand with natural pale nails and a white knit sweater sleeve holds a deep forest-green glass cream jar with a brushed gold lid, completely blank and unlabeled, at the left third of the frame, jar sharp and centered in the left half.",
      'Top-left background: a stem of white orchids in a glass vase. Below the jar: a cream linen tray with a gold gua sha tool on a dark wood desk. The right half of the frame is a clean plain warm-white wall, empty and uncluttered, reserved for a text overlay.',
      'Soft natural daylight, realistic skin texture, shallow depth of field.',
      NO_TEXT,
      NO_HANDS,
    ].join(' '),
  },
  {
    id: 'b-solid-card',
    version: 'b',
    file: '03-solid-card.png',
    purpose: '纯棕底文字卡 + 嵌手持图',
    card: 'solid-card',
    prompt: [
      PHOTO_STYLE,
      "Close-up smartphone photo: a woman's hand with natural pale nails and a white knit sleeve holds a deep forest-green glass cream jar with a brushed gold lid, completely blank and unlabeled, centered; a small dab of white cream is smeared on the back of her hand near the wrist.",
      'Soft pale pink-white seamless background, soft diffused daylight, natural skin texture, minimal composition.',
      NO_TEXT,
      NO_HANDS,
    ].join(' '),
  },
  {
    id: 'b-handheld',
    version: 'b',
    file: '04-handheld.png',
    purpose: '手持面霜 + 托盘场景',
    prompt: [
      PHOTO_STYLE,
      "A woman's hand with natural pale nails holds a deep forest-green glass cream jar with a brushed gold lid, completely blank and unlabeled, above a cream linen tray on a dark wood desk.",
      'Left of the tray: a gold Y-shaped gua sha tool; top-left: a light wood box; top-right: a round wooden tray with white orchid petals; bottom edge: a white knit sleeve; warm soft natural daylight, slight top-down angle.',
      NO_TEXT,
      NO_HANDS,
    ].join(' '),
  },
]

async function *sseEvents(body) {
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

function dataUrlToBuffer(dataUrl) {
  return Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64')
}

async function requestImage(prompt) {
  const url = `${IMAGE_ENDPOINT}/images/generations`
  let response
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: { Accept: 'text/event-stream', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: IMAGE_MODEL,
        prompt,
        stream: true,
        n: 1,
        size: REQUEST_SIZE,
        quality: QUALITY,
        output_format: 'png',
        partial_images: 0,
      }),
      signal: AbortSignal.timeout(10 * 60 * 1000),
    })
  } catch (error) {
    throw new Error(`请求图片端点失败（先确认 pnpm dev 已启动）：${error instanceof Error ? error.message : String(error)}`)
  }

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

async function imageBufferOf(item) {
  if (item.b64_json) return dataUrlToBuffer(item.b64_json)
  if (item.url) {
    const response = await fetch(item.url, { signal: AbortSignal.timeout(120_000) })
    if (!response.ok) throw new Error(`下载图片失败 HTTP ${response.status}`)
    return Buffer.from(await response.arrayBuffer())
  }
  throw new Error('图片既没有 b64_json 也没有 url')
}

async function requestCopy(version) {
  const spec = COPY_PROMPTS[version]
  let lastError
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      let response
      try {
        response = await fetch(`${TEXT_ENDPOINT}/chat/completions`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: TEXT_MODEL,
            messages: [
              { role: 'system', content: spec.system },
              { role: 'user', content: spec.user },
            ],
            temperature: 0.85,
            max_tokens: 2000,
            stream: false,
          }),
          signal: AbortSignal.timeout(120_000),
        })
      } catch (error) {
        throw new Error(`请求文本端点失败（先确认 pnpm dev 已启动）：${error instanceof Error ? error.message : String(error)}`)
      }
      if (!response.ok) {
        const text = await response.text().catch(() => '')
        throw new Error(`HTTP ${response.status}: ${text.replace(/\s+/g, ' ').slice(0, 300)}`)
      }
      const payload = await response.json()
      const message = payload?.choices?.[0]?.message ?? {}
      const content = Array.isArray(message.content)
        ? message.content.map((part) => part?.text ?? '').join('')
        : (message.content ?? message.reasoning_content ?? '')
      const raw = extractJsonObject(content)
      return version === 'a' ? normalizeCopyA(raw, { brands: true }) : normalizeCopyB(raw)
    } catch (error) {
      lastError = error
      if (attempt < 2) console.warn(`文案生成第 ${attempt} 次失败，重试：${error.message}`)
    }
  }
  throw lastError
}

function paintPhoto(context, image) {
  const rect = coverRect(image.width, image.height, WIDTH, HEIGHT)
  context.drawImage(image, rect.x, rect.y, rect.width, rect.height)
}

function drawPhotoTextCard(image, copy) {
  const canvas = createCanvas(WIDTH, HEIGHT)
  const context = canvas.getContext('2d')
  paintPhoto(context, image)

  // 绿色色块主标题：贴右，按文字宽度自适应色块
  const title = copy.cardTitle
  const titleMeasure = measureBoldWith(context)
  const titleSize = fitFontSize(title, { maxWidth: 340, maxSize: 46, minSize: 30, measure: titleMeasure })
  setFont(context, { weight: 'bold', size: titleSize })
  const textWidth = context.measureText(title).width
  const blockWidth = Math.min(700, Math.round(textWidth + 56))
  const blockHeight = Math.round(titleSize + 38)
  const blockX = 1008 - blockWidth
  const blockY = 762
  context.fillStyle = '#4f9f77'
  context.fillRect(blockX, blockY, blockWidth, blockHeight)
  context.fillStyle = '#ffffff'
  context.textAlign = 'left'
  context.textBaseline = 'middle'
  context.fillText(title, blockX + 28, blockY + blockHeight / 2 + 1)

  // 右侧正文：右对齐，自动换行与缩放，空间不够时逐级缩字号
  const bodyMaxWidth = 480
  const bodyRight = 1012
  let bodySize = 31
  let bodyLineHeight = Math.round(bodySize * 1.72)
  let bodyGap = Math.round(bodySize * 0.7)
  let wrapped = []
  let totalHeight = 0
  const bodyTop = blockY + blockHeight + 54
  const available = 1396 - bodyTop

  for (let size = 31; size >= 20; size -= 1) {
    bodySize = size
    bodyLineHeight = Math.round(size * 1.72)
    bodyGap = Math.round(size * 0.7)
    const measure = measureWith(context)
    wrapped = []
    totalHeight = 0
    for (const item of copy.cardLines) {
      if (!item) {
        wrapped.push('')
        totalHeight += bodyGap
        continue
      }
      const lines = wrapLines(item, bodyMaxWidth, (text) => measure(text, size))
      for (const line of lines) {
        wrapped.push(line)
        totalHeight += bodyLineHeight
      }
    }
    if (totalHeight <= available) break
  }

  setFont(context, { size: bodySize })
  context.textAlign = 'right'
  context.textBaseline = 'alphabetic'
  let y = bodyTop + bodySize
  for (const line of wrapped) {
    if (!line) {
      y += bodyGap
      continue
    }
    context.save()
    context.shadowColor = 'rgba(255, 255, 255, 0.82)'
    context.shadowBlur = 5
    context.fillStyle = '#1c1c1c'
    context.fillText(line, bodyRight, y)
    context.restore()
    y += bodyLineHeight
  }

  return canvas.toBuffer('image/png')
}

function drawSolidCard(image, copy) {
  const canvas = createCanvas(WIDTH, HEIGHT)
  const context = canvas.getContext('2d')
  context.fillStyle = '#74564b'
  context.fillRect(0, 0, WIDTH, HEIGHT)

  const marginX = 52
  const maxWidth = WIDTH - marginX * 2

  // 顶部白色粗体标题（可含 emoji）
  const titleMeasure = measureBoldWith(context)
  const titleSize = fitFontSize(copy.solidTitle, {
    maxWidth,
    maxSize: 44,
    minSize: 30,
    measure: titleMeasure,
  })
  setFont(context, { weight: 'bold', size: titleSize })
  const titleLines = wrapLines(copy.solidTitle, maxWidth, (text) => context.measureText(text).width)
  const titleLineHeight = Math.round(titleSize * 1.36)
  context.fillStyle = '#ffffff'
  context.textAlign = 'left'
  context.textBaseline = 'top'
  let y = 54
  for (const line of titleLines) {
    context.fillText(line, marginX, y)
    y += titleLineHeight
  }
  y += 22

  // 纯色卡片正文
  const paragraphSize = 27
  const paragraphLineHeight = Math.round(paragraphSize * 1.62)
  setFont(context, { size: paragraphSize })
  for (const paragraph of copy.solidParagraphs) {
    const lines = wrapLines(paragraph, 920, (text) => context.measureText(text).width)
    for (const line of lines) {
      context.fillText(line, marginX, y)
      y += paragraphLineHeight
    }
    y += 10
  }

  // 右下角收尾文案
  const footerSize = 29
  const footerLineHeight = Math.round(footerSize * 1.55)
  setFont(context, { size: footerSize })
  const footerLines = []
  for (const item of copy.solidFooter) {
    footerLines.push(...wrapLines(item, 520, (text) => context.measureText(text).width))
  }
  const footerHeight = footerLines.length * footerLineHeight
  const footerBottom = HEIGHT - 96
  const footerTop = footerBottom - footerHeight

  // 中间嵌入产品图：对齐原帖 567x725 比例，位置随正文高度动态调整
  const imageX = 84
  const imageTop = Math.max(425, Math.min(y + 38, footerTop - 380))
  const imageHeight = Math.min(725, footerTop - 28 - imageTop)
  const imageWidth = Math.round(imageHeight * (567 / 725))
  const rect = coverRect(image.width, image.height, imageWidth, imageHeight)
  context.save()
  context.beginPath()
  context.rect(imageX, imageTop, imageWidth, imageHeight)
  context.clip()
  context.drawImage(image, imageX + rect.x, imageTop + rect.y, rect.width, rect.height)
  context.restore()

  // 画回文字（嵌图绘制不影响字体状态，但 textBaseline 需重置）
  context.fillStyle = '#ffffff'
  context.textAlign = 'right'
  context.textBaseline = 'top'
  let footerY = footerTop
  for (const line of footerLines) {
    context.fillText(line, WIDTH - marginX, footerY)
    footerY += footerLineHeight
  }

  return canvas.toBuffer('image/png')
}

async function composeShot(shot, buffer, copy) {
  const image = await loadImage(buffer)
  if (shot.card === 'photo-text') return drawPhotoTextCard(image, copy)
  if (shot.card === 'solid-card') return drawSolidCard(image, copy)
  const canvas = createCanvas(WIDTH, HEIGHT)
  const context = canvas.getContext('2d')
  paintPhoto(context, image)
  return canvas.toBuffer('image/png')
}

function versionDir(version) {
  return `version-${version}`
}

function manifestPathOf(version) {
  return join(OUT, versionDir(version), 'manifest.json')
}

async function loadManifest(version) {
  const file = manifestPathOf(version)
  if (!existsSync(file)) return { model: IMAGE_MODEL, textModel: TEXT_MODEL, shots: [] }
  try {
    const parsed = JSON.parse(await readFile(file, 'utf8'))
    return { model: IMAGE_MODEL, textModel: TEXT_MODEL, shots: Array.isArray(parsed.shots) ? parsed.shots : [] }
  } catch {
    return { model: IMAGE_MODEL, textModel: TEXT_MODEL, shots: [] }
  }
}

async function ensureCopy(version) {
  const dir = join(OUT, versionDir(version))
  await mkdir(join(dir, 'images'), { recursive: true })
  const file = join(dir, 'copy.json')
  if (!FORCE && existsSync(file)) {
    const cached = JSON.parse(await readFile(file, 'utf8'))
    try {
      return version === 'a' ? normalizeCopyA(cached, { brands: true }) : normalizeCopyB(cached)
    } catch {
      // 旧缓存不合规时重新生成
    }
  }
  console.log(`\n生成版本 ${version.toUpperCase()} 文案（${TEXT_MODEL}）…`)
  const copy = await requestCopy(version)
  await writeFile(file, JSON.stringify(copy, null, 2))
  await writePublishFiles(version, copy)
  console.log(`文案完成：${copy.title}`)
  return copy
}

async function writePublishFiles(version, copy) {
  const dir = join(OUT, versionDir(version))
  await mkdir(join(dir, 'images'), { recursive: true })
  const tagsLine = copy.tags.map((tag) => `#${tag}`).join(' ')
  const publish = `# ${copy.title}\n\n${copy.paragraphs.join('\n\n')}\n\n${tagsLine}\n`
  await writeFile(join(dir, 'publish.md'), publish)
  await writeFile(join(dir, 'title.txt'), `${copy.title}\n`)
  await writeFile(join(dir, 'body.md'), `${copy.paragraphs.join('\n\n')}\n`)
  await writeFile(join(dir, 'tags.txt'), `${tagsLine}\n`)
}

async function runShot(shot, copy, manifest) {
  const target = join(OUT, versionDir(shot.version), 'images', shot.file)
  const started = Date.now()
  let lastError
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      console.log(`生成 ${shot.id}（${shot.purpose}）· ${REQUEST_SIZE} · ${QUALITY}`)
      const item = await requestImage(shot.prompt)
      const buffer = await imageBufferOf(item)
      const png = await composeShot(shot, buffer, copy)
      await writeFile(target, png)
      const entry = {
        id: shot.id,
        version: shot.version,
        file: `images/${shot.file}`,
        purpose: shot.purpose,
        prompt: shot.prompt,
        revisedPrompt: item.revised_prompt ?? null,
        seed: item.seed ?? null,
        bytes: png.length,
        width: WIDTH,
        height: HEIGHT,
        elapsedMs: Date.now() - started,
        generatedAt: new Date().toISOString(),
      }
      manifest.shots = [...manifest.shots.filter((row) => row.id !== shot.id), entry]
      manifest.shots.sort((left, right) => {
        const leftIndex = SHOTS.findIndex((row) => row.id === left.id)
        const rightIndex = SHOTS.findIndex((row) => row.id === right.id)
        return leftIndex - rightIndex
      })
      await writeFile(manifestPathOf(shot.version), JSON.stringify(manifest, null, 2))
      console.log(`完成 ${shot.file} · ${Math.round(png.length / 1024)} KB · ${Math.round(entry.elapsedMs / 1000)}s`)
      return entry
    } catch (error) {
      lastError = error
      if (attempt < 2) {
        console.warn(`  ${shot.id} 第 ${attempt} 次失败，3 秒后重试：${error.message}`)
        await new Promise((resolveDelay) => setTimeout(resolveDelay, 3000))
      }
    }
  }
  throw lastError
}

function escapeHtml(text) {
  return String(text ?? '').replace(/[&<>"]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char])
}

function copyBlockHtml(copy) {
  const tagsLine = copy.tags.map((tag) => `#${tag}`).join(' ')
  const rows = []
  if (copy.brandLeft) rows.push(['左瓶品牌', copy.brandLeft])
  if (copy.brandRight) rows.push(['右瓶品牌', copy.brandRight])
  if (copy.brand) rows.push(['品牌', copy.brand])
  if (copy.productName) rows.push(['产品名', copy.productName])
  if (copy.cardTitle) rows.push(['卡片标题', copy.cardTitle])
  if (copy.solidTitle) rows.push(['纯色卡标题', copy.solidTitle])
  const extra = rows
    .map(([label, value]) => `<div class="kv"><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong></div>`)
    .join('\n  ')
  return `<section class="copy">
  <h2>发布文案</h2>
  <div class="kv"><span>标题</span><strong>${escapeHtml(copy.title)}</strong></div>
  ${extra}
  <div class="body">${copy.paragraphs.map((p) => `<p>${escapeHtml(p)}</p>`).join('')}</div>
  <div class="tags">${escapeHtml(tagsLine)}</div>
</section>`
}

async function writeVersionPage(version, manifest, copy) {
  const dir = join(OUT, versionDir(version))
  const labels = {
    a: '版本 A · 实拍感护肤好物图（帖 1 风格）',
    b: '版本 B · 图文卡片套图（帖 2 风格）',
  }
  const cards = manifest.shots
    .map(
      (shot) => `<figure>
        <img src="${escapeHtml(shot.file)}" alt="${escapeHtml(shot.purpose)}" loading="lazy" />
        <figcaption>
          <strong>${escapeHtml(shot.purpose)}</strong>
          <span>${shot.width}×${shot.height} · seed ${shot.seed ?? '—'} · ${Math.round(shot.elapsedMs / 1000)}s</span>
          <details><summary>提示词</summary><pre>${escapeHtml(shot.prompt)}</pre></details>
        </figcaption>
      </figure>`,
    )
    .join('\n')
  const html = `<!doctype html>
<html lang="zh-CN">
<meta charset="utf-8" />
<title>${escapeHtml(labels[version])}</title>
<style>
  body { margin: 0; padding: 40px 32px 64px; background: #f5efe6; color: #332b26; font: 14px/1.7 -apple-system, "PingFang SC", "Hiragino Sans GB", sans-serif; }
  header, main, .copy { max-width: 1180px; margin: 0 auto; }
  h1 { margin: 0 0 8px; font-size: 28px; }
  h2 { margin: 0 0 14px; font-size: 17px; }
  p.meta { margin: 0 0 24px; color: #7a6a5e; }
  .copy { margin-bottom: 34px; background: #fbf6ee; border: 1px solid #e4d6c4; border-radius: 14px; padding: 20px 22px; }
  .kv { display: flex; gap: 12px; margin: 4px 0; }
  .kv span { color: #8a7a6d; min-width: 72px; }
  .body p { margin: 8px 0; }
  .tags { margin-top: 8px; color: #3f6f8a; }
  main { display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 24px; }
  figure { margin: 0; background: #fbf6ee; border: 1px solid #e4d6c4; border-radius: 14px; overflow: hidden; }
  figure img { display: block; width: 100%; height: auto; background: #e8dfd3; }
  figcaption { padding: 12px 14px 16px; display: grid; gap: 6px; }
  figcaption span { color: #8a7a6d; font-size: 12px; }
  details { margin-top: 4px; }
  summary { cursor: pointer; color: #7a5a3c; font-size: 12px; }
  pre { white-space: pre-wrap; word-break: break-word; margin: 8px 0 0; padding: 10px; background: #f2e8da; border-radius: 8px; font-size: 11px; line-height: 1.55; max-height: 240px; overflow: auto; }
</style>
<header>
  <h1>${escapeHtml(labels[version])}</h1>
  <p class="meta">图片模型 ${escapeHtml(manifest.model)} · 文本模型 ${escapeHtml(manifest.textModel)} · 共 ${manifest.shots.length} 张 · 由 scripts/goods-share.mjs 生成</p>
</header>
${copyBlockHtml(copy)}
<main>${cards}</main>
</html>`
  await writeFile(join(dir, 'index.html'), html)
}

async function writeRootPage() {
  const versions = [
    { key: 'a', title: '版本 A · 实拍感护肤好物图', desc: '3 张 3:4 实拍感图，纯文生图，无排版文字（帖 1 风格）' },
    { key: 'b', title: '版本 B · 图文卡片套图', desc: '4 张 3:4 套图，含两种文字卡版式（帖 2 风格）' },
  ].filter((item) => existsSync(join(OUT, versionDir(item.key), 'index.html')))
  if (versions.length === 0) return
  const links = versions
    .map(
      (item) => `<a class="card" href="${versionDir(item.key)}/index.html">
        <h2>${escapeHtml(item.title)}</h2>
        <p>${escapeHtml(item.desc)}</p>
      </a>`,
    )
    .join('\n')
  const html = `<!doctype html>
<html lang="zh-CN">
<meta charset="utf-8" />
<title>好物分享 · 两个版本</title>
<style>
  body { margin: 0; padding: 56px 32px; background: #f5efe6; color: #332b26; font: 15px/1.7 -apple-system, "PingFang SC", "Hiragino Sans GB", sans-serif; }
  header, main { max-width: 900px; margin: 0 auto; }
  h1 { margin: 0 0 8px; font-size: 28px; }
  p.meta { margin: 0 0 28px; color: #7a6a5e; }
  main { display: grid; gap: 18px; }
  .card { display: block; padding: 22px 24px; background: #fbf6ee; border: 1px solid #e4d6c4; border-radius: 14px; color: inherit; text-decoration: none; }
  .card:hover { border-color: #c9b397; }
  .card h2 { margin: 0 0 6px; font-size: 19px; }
  .card p { margin: 0; color: #6f6054; }
</style>
<header>
  <h1>小红书好物分享 · 两个版本</h1>
  <p class="meta">各一张版本预览；点击进入对应版本的成图、文案与提示词。</p>
</header>
<main>${links}</main>
</html>`
  await writeFile(join(OUT, 'index.html'), html)
}

async function main() {
  if (!existsSync(join(ROOT, '.env'))) throw new Error('缺少 .env')
  const unknown = ONLY.filter((id) => !SHOTS.some((shot) => shot.id === id))
  if (unknown.length > 0) throw new Error(`--only 没有匹配的图：${unknown.join(', ')}`)
  const targets = SHOTS.filter((shot) => VERSIONS.includes(shot.version) && (ONLY.length === 0 || ONLY.includes(shot.id)))
  if (targets.length === 0) throw new Error('没有可生成的图：检查 --version / --only')

  console.log(`图片端点 ${IMAGE_ENDPOINT} · ${IMAGE_MODEL} · 文本端点 ${TEXT_MODEL} · 字体 ${CJK_FONT}`)

  const copies = {}
  for (const version of VERSIONS) {
    copies[version] = await ensureCopy(version)
    await writePublishFiles(version, copies[version])
  }

  for (const version of VERSIONS) {
    const manifest = await loadManifest(version)
    const versionShots = targets.filter((shot) => shot.version === version)
    if (versionShots.length === 0) {
      if (existsSync(manifestPathOf(version))) {
        await writeFile(manifestPathOf(version), JSON.stringify(manifest, null, 2))
      }
      await writeVersionPage(version, manifest, copies[version])
      continue
    }
    for (const shot of versionShots) {
      const target = join(OUT, versionDir(version), 'images', shot.file)
      const existing = manifest.shots.find((row) => row.id === shot.id)
      const regenerate = FORCE || ONLY.includes(shot.id)
      if (!regenerate && existsSync(target) && existing?.bytes > 0) {
        console.log(`跳过 ${shot.file}（已存在；需要重生成加 --force 或 --only ${shot.id}）`)
        continue
      }
      await runShot(shot, copies[version], manifest)
      await writeVersionPage(version, manifest, copies[version])
    }
    await writeVersionPage(version, manifest, copies[version])
  }

  await writeRootPage()
  console.log(`\n产物目录 ${OUT}`)
  console.log(`汇总页 ${join(OUT, 'index.html')}`)
}

await main()
