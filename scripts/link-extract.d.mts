import type { IncomingMessage, ServerResponse } from 'node:http'

export type LinkPlatform = 'xhs' | 'douyin'

export interface LinkUrlInfo {
  url: string
  platform: LinkPlatform
}

export function detectPlatform(value: string): LinkPlatform | null

export function extractUrlFromText(value: string): string

export function assertLinkUrl(value: string): LinkUrlInfo

export function normalizeXhsComments(raw: unknown): unknown[]

export function normalizeDouyinComments(raw: unknown): unknown[]

export function linkHealth(): Promise<{ ego: boolean; platforms: LinkPlatform[] }>

export function linkMiddleware(
  req: IncomingMessage,
  res: ServerResponse,
  next: (error?: unknown) => void,
): Promise<void>
