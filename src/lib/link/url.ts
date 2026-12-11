import type { LinkPlatform } from './types'

const XHS_HOSTS = new Set(['xhslink.cn', 'xhslink.com', 'xiaohongshu.com'])
const DOUYIN_HOSTS = new Set(['douyin.com', 'iesdouyin.com'])

function isXhsHost(hostname: string): boolean {
  const host = hostname.toLowerCase()
  return XHS_HOSTS.has(host) || host.endsWith('.xiaohongshu.com')
}

function isDouyinHost(hostname: string): boolean {
  const host = hostname.toLowerCase()
  return DOUYIN_HOSTS.has(host) || host.endsWith('.douyin.com') || host.endsWith('.iesdouyin.com')
}

/** 从分享文案里取第一个链接，去掉中文标点尾巴。 */
export function extractUrlFromText(value: string): string {
  const text = String(value ?? '')
  const match = text.match(/https?:\/\/[A-Za-z0-9\-._~:/?#[\]@!$&'()*+,;=%]+/)
  if (!match) return ''
  return match[0].replace(/[),.;，。；）]+$/u, '')
}

export function detectPlatform(value: string): LinkPlatform | null {
  try {
    const parsed = new URL(value)
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null
    if (isXhsHost(parsed.hostname)) return 'xhs'
    if (isDouyinHost(parsed.hostname)) return 'douyin'
    return null
  } catch {
    return null
  }
}

/** 输入框提示：支持直接粘贴分享文案，先抽出链接再判断平台。 */
export function parseLinkInput(value: string): { url: string; platform: LinkPlatform | null; error: string | null } {
  const url = extractUrlFromText(value) || value.trim()
  if (!url) return { url: '', platform: null, error: '先粘贴小红书或抖音链接' }
  const platform = detectPlatform(url)
  if (!platform) return { url, platform: null, error: '只支持小红书或抖音链接' }
  return { url, platform, error: null }
}
