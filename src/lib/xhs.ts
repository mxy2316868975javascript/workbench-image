/**
 * 小红书链接导入的纯函数：分享链接识别、CDN 图片过滤去重、响应类型。
 * 同时被浏览器端（弹窗）和 Vite 中间件（server/xhs-import.ts）引用，
 * 因此这里不能依赖 DOM 或 Node 专有 API。
 */

/** 历史兼容常量：小红书图片不再按数量截断，实际限制由体积和请求端点决定。 */
export const MAX_XHS_IMAGES = Number.POSITIVE_INFINITY

export type XhsImportErrorCode =
  | 'bad_request'
  | 'not_xhs_link'
  | 'ego_missing'
  | 'ego_timeout'
  | 'ego_failed'
  | 'login_required'
  | 'no_images'
  | 'image_not_allowed'
  | 'image_too_large'
  | 'image_fetch_failed'
  | 'internal'

export interface XhsNoteImage {
  url: string
}

export interface XhsNote {
  id: string
  title: string
  author: string
  /** 笔记正文（caption）；用于文案风格参考，不直接作为最终文章 */
  desc: string
  url: string
  images: XhsNoteImage[]
}

export interface XhsNoteResponse {
  ok: boolean
  note?: XhsNote
  error?: string
  code?: XhsImportErrorCode
  /** 解析成功但信息不完整时的提示，例如没读到页面状态、只从 DOM 兜底提取 */
  warning?: string
}

/** 短链域名，跳转后才是真正的笔记页 */
const XHS_SHORT_HOSTS = ['xhslink.cn', 'xhslink.com']
/** 笔记域名，包含国际版 rednote */
const XHS_NOTE_HOSTS = ['xiaohongshu.com', 'rednote.com']
/** 笔记图片 CDN；只允许这些域名走图片代理，避免变成任意 URL 代理 */
const XHS_IMAGE_HOSTS = ['xhscdn.com', 'rednotecdn.com']

/** 链接末尾可能粘上的中英文标点 */
const TRAILING_PUNCTUATION = /[.,;:!?~，。；：！？、）)\]】」』…》]+$/

function hostMatches(hostname: string, domain: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, '')
  return host === domain || host.endsWith(`.${domain}`)
}

export function isXhsNoteHost(hostname: string): boolean {
  return XHS_NOTE_HOSTS.some((domain) => hostMatches(hostname, domain))
}

export function isXhsShortHost(hostname: string): boolean {
  return XHS_SHORT_HOSTS.some((domain) => hostMatches(hostname, domain))
}

export function isXhsShareHost(hostname: string): boolean {
  return isXhsNoteHost(hostname) || isXhsShortHost(hostname)
}

/** 把用户粘贴的裸域名补成 https，并校验 host 必须是小红书 */
export function normalizeXhsShareUrl(raw: string): string | null {
  const trimmed = raw.trim()
  if (!trimmed) return null
  const candidate = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`
  let url: URL
  try {
    url = new URL(candidate)
  } catch {
    return null
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
  if (url.username || url.password) return null
  if (!isXhsShareHost(url.hostname)) return null
  url.protocol = 'https:'
  if (url.port === '80' || url.port === '443') url.port = ''
  url.hash = ''
  return url.toString()
}

/**
 * 从整段分享文案里找第一个小红书链接。
 * 支持 `https://xhslink.cn/...`、裸域名，也支持文案前后夹带中文。
 */
export function extractXhsShareUrl(text: string): string | null {
  if (!text) return null
  const schemeRe = /https?:\/\/[^\s<>"'`）)】\]，。！？；：、]+/gi
  for (const match of text.matchAll(schemeRe)) {
    const normalized = normalizeXhsShareUrl(match[0].replace(TRAILING_PUNCTUATION, ''))
    if (normalized) return normalized
  }
  const bareRe =
    /(?:^|[\s([{（【「])((?:(?:[a-z0-9-]+\.)*(?:xhslink\.cn|xhslink\.com|xiaohongshu\.com|rednote\.com))\/[^\s<>"'`）)】\]，。！？；：、]+)/gi
  for (const match of text.matchAll(bareRe)) {
    const normalized = normalizeXhsShareUrl(match[1].replace(TRAILING_PUNCTUATION, ''))
    if (normalized) return normalized
  }
  return null
}

/** 从笔记 URL 中提取 24 位十六进制 note id */
export function extractXhsNoteId(raw: string): string | null {
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    return null
  }
  const scoped = url.pathname.match(/\/(?:explore|discovery\/item|note)\/([0-9a-f]{16,})/i)
  if (scoped) return scoped[1].toLowerCase()
  const any = url.pathname.match(/([0-9a-f]{24})/i)
  return any ? any[1].toLowerCase() : null
}

/** 基础 HTML 实体解码：标题和 DOM 属性里常见 */
export function decodeHtmlEntities(value: string): string {
  return value.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (entity, code: string) => {
    const lower = code.toLowerCase()
    if (lower === 'amp') return '&'
    if (lower === 'lt') return '<'
    if (lower === 'gt') return '>'
    if (lower === 'quot') return '"'
    if (lower === 'apos' || lower === '39') return "'"
    if (lower === 'nbsp') return ' '
    if (lower.startsWith('#x')) {
      const n = Number.parseInt(lower.slice(2), 16)
      return Number.isFinite(n) && n >= 0 && n <= 0x10ffff ? String.fromCodePoint(n) : entity
    }
    if (lower.startsWith('#')) {
      const n = Number.parseInt(lower.slice(1), 10)
      return Number.isFinite(n) && n >= 0 && n <= 0x10ffff ? String.fromCodePoint(n) : entity
    }
    return entity
  })
}

/** 清掉小红书页面自动加在标题后面的站点名 */
export function cleanXhsNoteTitle(raw: string): string {
  const title = decodeHtmlEntities(raw)
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\s*[-–—|]\s*(小红书|rednote|RedNote)\s*$/i, '')
    .trim()
  if (!title || title === '小红书 - 你的生活兴趣社区') return ''
  return title
}

function isXhsImageHost(hostname: string): boolean {
  return XHS_IMAGE_HOSTS.some((domain) => hostMatches(hostname, domain))
}

/** 图片 CDN 之外的静态资源域名，即使挂在 xhscdn 下也不是笔记图片 */
function looksLikeUiAsset(hostname: string, pathname: string): boolean {
  const host = hostname.toLowerCase()
  const path = pathname.toLowerCase()
  if (host.startsWith('fe-') || host.startsWith('picasso-')) return true
  if (host.includes('avatar')) return true
  if (path.includes('/comment/') || path.includes('/avatar/')) return true
  return /(?:^|[/._-])(logo|favicon|sprite|emoji|icon|qr)(?:[/._-]|$)/.test(path)
}

/** 规范化单个图片地址：补 https、解码实体、拒绝非小红书 CDN */
export function normalizeXhsImageUrl(raw: string): string | null {
  if (typeof raw !== 'string') return null
  let value = decodeHtmlEntities(raw.trim())
  if (!value) return null
  if (value.startsWith('//')) value = `https:${value}`
  if (/^http:\/\//i.test(value)) value = `https://${value.slice('http://'.length)}`
  let url: URL
  try {
    url = new URL(value)
  } catch {
    return null
  }
  if (url.protocol !== 'https:') return null
  if (url.username || url.password) return null
  if (url.port) return null
  if (!isXhsImageHost(url.hostname)) return null
  url.hash = ''
  return url.toString()
}

/** 规范化后的小红书笔记图片地址：既要在 CDN 白名单内，也要排除头像 / 评论 / 图标等 UI 资源 */
export function isXhsNoteImageUrl(raw: string): boolean {
  const normalized = normalizeXhsImageUrl(raw)
  if (!normalized) return false
  const url = new URL(normalized)
  return !looksLikeUiAsset(url.hostname, url.pathname)
}

/** 同一张图在 state / DOM 里会有不同尺寸和 host，按 CDN 路径最后一段的图片 token 去重 */
export function xhsImageDedupeKey(url: string): string {
  try {
    const parsed = new URL(url)
    const segments = parsed.pathname.split('/').filter(Boolean)
    const last = segments[segments.length - 1] ?? parsed.pathname
    return last.split('!')[0]
  } catch {
    return url
  }
}

/** 预览图优先级低于正式图；去重时保留分数高的 */
function imageQualityScore(url: string): number {
  const lower = url.toLowerCase()
  if (lower.includes('!nd_prv')) return 0
  if (lower.includes('!nd_dft')) return 2
  if (lower.includes('!nc_n_')) return 1
  return 2
}

/**
 * 过滤 DOM 里的杂图（头像、评论、图标、其他笔记封面），按图片 token 去重并保序。
 * 笔记 state 的 imageList 会排在输入最前面，因此结果顺序以 state 为准。
 */
export function filterXhsNoteImages(rawUrls: string[]): XhsNoteImage[] {
  const seen = new Map<string, { url: string; score: number; order: number }>()
  let order = 0
  for (const raw of rawUrls) {
    const url = normalizeXhsImageUrl(raw)
    if (!url) continue
    const parsed = new URL(url)
    if (looksLikeUiAsset(parsed.hostname, parsed.pathname)) continue
    const key = xhsImageDedupeKey(url)
    if (!key) continue
    const score = imageQualityScore(url)
    const existing = seen.get(key)
    if (!existing) {
      seen.set(key, { url, score, order: order++ })
    } else if (score > existing.score) {
      existing.url = url
      existing.score = score
    }
  }
  return [...seen.values()]
    .sort((a, b) => a.order - b.order)
    .map((item) => ({ url: item.url }))
}
