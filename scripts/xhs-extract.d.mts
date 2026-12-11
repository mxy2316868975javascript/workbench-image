import type { IncomingMessage, ServerResponse } from 'node:http'

export interface ParsedXhsNote {
  title: string
  desc: string
  author: string
  tags: string[]
  imageUrls: string[]
}

export interface XhsNote {
  url: string
  title: string
  desc: string
  author: string
  tags: string[]
  /** data:image/... 形式的配图，最多 4 张 */
  images: string[]
}

export function parseXhsHtml(html: string): ParsedXhsNote

export function parseXhsStats(html: string): {
  likes: number | null
  collects: number | null
  comments: number | null
  shares: number | null
  publishedAt: string
}

export function fetchHtml(url: string): Promise<{ html: string; finalUrl: string }>

export function downloadImages(urls: string[]): Promise<string[]>

export function extractXhsMeta(
  url: string,
  options?: { topImages?: number },
): Promise<{
  url: string
  resolvedUrl: string
  title: string
  desc: string
  author: string
  tags: string[]
  imageUrls: string[]
  images: string[]
  stats: {
    likes: number | null
    collects: number | null
    comments: number | null
    shares: number | null
    publishedAt: string
  }
}>

export function extractXhsNote(url: string): Promise<XhsNote>

export function xhsMiddleware(
  req: IncomingMessage,
  res: ServerResponse,
  next: (error?: unknown) => void,
): void
