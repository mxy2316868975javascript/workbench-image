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

export function extractXhsNote(url: string): Promise<XhsNote>

export function xhsMiddleware(
  req: IncomingMessage,
  res: ServerResponse,
  next: (error?: unknown) => void,
): void
