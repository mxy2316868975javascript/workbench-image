/** 本地 dev/preview 请求防护与有界读取：域名白名单、逐跳重定向、流式限额、栅格图片校验、同源校验。 */

export const IMAGE_HOSTS = ['xhscdn.com', 'douyinpic.com', 'douyin.com']
const RASTER_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif'])
const MAX_REDIRECTS = 5
const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]'])

/** host 必须精确等于 domain，或者是 domain 的带点子域，不能只做 endsWith。 */
export function hostMatches(hostname, domains) {
  const host = String(hostname ?? '').toLowerCase()
  return domains.some((domain) => host === domain || host.endsWith(`.${domain}`))
}

export function isRasterMime(mime) {
  return RASTER_MIMES.has(mime)
}

export function assertImageUrl(value) {
  let parsed
  try {
    parsed = new URL(value)
  } catch {
    throw new Error('配图地址格式不对')
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('只支持 http(s) 图片')
  }
  if (!hostMatches(parsed.hostname, IMAGE_HOSTS)) {
    throw new Error('配图域名不在允许范围')
  }
  return parsed
}

/** 手动跟随重定向，每一跳请求前都先校验目标域名，避免先请求内网再报错。 */
export async function fetchImage(startUrl, { headers = {}, signal } = {}) {
  let current = assertImageUrl(startUrl).toString()
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    const response = await fetch(current, { redirect: 'manual', headers, signal })
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location')
      if (!location) throw new Error('配图返回了空重定向')
      try {
        await response.body?.cancel?.()
      } catch {
        // 忽略取消响应体失败
      }
      current = assertImageUrl(new URL(location, current).toString()).toString()
      continue
    }
    return response
  }
  throw new Error('重定向次数过多')
}

/** 有界读取响应体：先看 Content-Length，再按流累计字节，超限立即取消并抛错。 */
export async function readLimited(response, limit, tooLargeMessage = '响应体过大') {
  const declared = Number(response.headers?.get?.('content-length') ?? 0)
  if (Number.isFinite(declared) && declared > limit) {
    try {
      await response.body?.cancel?.()
    } catch {
      // 忽略取消响应体失败
    }
    throw new Error(tooLargeMessage)
  }
  if (response.body && typeof response.body.getReader === 'function') {
    const reader = response.body.getReader()
    const chunks = []
    let total = 0
    try {
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        if (!value) continue
        total += value.byteLength
        if (total > limit) {
          try {
            await reader.cancel()
          } catch {
            // 忽略取消失败，仍按超限处理
          }
          throw new Error(tooLargeMessage)
        }
        chunks.push(Buffer.from(value))
      }
    } catch (error) {
      if (error instanceof Error && error.message === tooLargeMessage) throw error
      throw error
    }
    return Buffer.concat(chunks)
  }
  const buffer = Buffer.from(await response.arrayBuffer())
  if (buffer.length > limit) throw new Error(tooLargeMessage)
  return buffer
}

export async function readLimitedText(response, limit, tooLargeMessage = '响应体过大') {
  const buffer = await readLimited(response, limit, tooLargeMessage)
  return new TextDecoder().decode(buffer)
}

export function sniffRasterMagic(value) {
  const buffer = Buffer.isBuffer(value)
    ? value
    : Buffer.from(value.buffer, value.byteOffset, value.byteLength)
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'image/jpeg'
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'image/png'
  }
  if (buffer.length >= 6) {
    const head = buffer.subarray(0, 6).toString('ascii')
    if (head === 'GIF87a' || head === 'GIF89a') return 'image/gif'
  }
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp'
  }
  if (buffer.length >= 12 && buffer.subarray(4, 8).toString('ascii') === 'ftyp') {
    const brand = buffer.subarray(8, 12).toString('ascii')
    if (brand === 'avif' || brand === 'avis') return 'image/avif'
    const compatible = buffer.subarray(16, Math.min(buffer.length, 32)).toString('ascii')
    if (compatible.includes('avif') || compatible.includes('avis')) return 'image/avif'
  }
  return ''
}

/** 只允许真实栅格图片；拒绝 SVG 和 MIME 与魔数不一致的伪装响应。 */
export function sniffRasterMime(buffer, declaredType = '') {
  const declared = String(declaredType ?? '')
    .split(';')[0]
    .trim()
    .toLowerCase()
    .replace(/^image\/jpg$/, 'image/jpeg')
  if (declared && declared.startsWith('image/') && !RASTER_MIMES.has(declared)) {
    throw new Error('不支持的图片格式')
  }
  if (declared && !declared.startsWith('image/') && declared !== 'application/octet-stream') {
    throw new Error('不支持的图片格式')
  }
  const magic = sniffRasterMagic(buffer)
  if (!magic) throw new Error('不支持的图片格式')
  if (declared && RASTER_MIMES.has(declared) && declared !== magic) {
    throw new Error('不支持的图片格式')
  }
  return magic
}

function headerOf(headers, name) {
  if (!headers) return ''
  const target = name.toLowerCase()
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() !== target) continue
    if (Array.isArray(value)) return String(value[0] ?? '')
    return String(value ?? '')
  }
  return ''
}

function hostnameOfHostHeader(value) {
  try {
    return new URL(`http://${value}`).hostname.toLowerCase()
  } catch {
    return ''
  }
}

function loopbackAllowed(hostname) {
  const host = hostname.toLowerCase()
  if (LOOPBACK_HOSTS.has(host)) return true
  const devUrl = (process.env.WORKBENCH_DEV_URL ?? '').trim()
  if (!devUrl) return false
  try {
    return new URL(devUrl).hostname.toLowerCase() === host
  } catch {
    return false
  }
}

/** 校验本地中间件请求：只允许回环 Host、同源 Origin、非跨站 Sec-Fetch-Site；POST 强制 JSON。 */
export function localRequestError(req, { requireJson = false } = {}) {
  const headers = req?.headers ?? {}
  const hostHeader = headerOf(headers, 'host').trim()
  const hostname = hostHeader ? hostnameOfHostHeader(hostHeader) : ''
  if (!hostHeader || !hostname || !loopbackAllowed(hostname)) {
    return { status: 403, error: '只允许本机访问' }
  }
  const origin = headerOf(headers, 'origin').trim()
  if (origin) {
    let parsed
    try {
      parsed = new URL(origin)
    } catch {
      return { status: 403, error: '禁止跨站请求' }
    }
    if (parsed.host.toLowerCase() !== hostHeader.toLowerCase()) {
      return { status: 403, error: '禁止跨站请求' }
    }
  }
  const fetchSite = headerOf(headers, 'sec-fetch-site').trim().toLowerCase()
  if (fetchSite && fetchSite !== 'same-origin' && fetchSite !== 'none') {
    return { status: 403, error: '禁止跨站请求' }
  }
  if (requireJson) {
    const contentType = headerOf(headers, 'content-type').split(';')[0].trim().toLowerCase()
    if (contentType !== 'application/json') {
      return { status: 415, error: '只支持 application/json' }
    }
  }
  return null
}
