import type { IncomingMessage, ServerResponse } from 'node:http'

export type LinkPlatform = 'xhs' | 'douyin'

export interface LinkUrlInfo {
  url: string
  platform: LinkPlatform
}

export function detectPlatform(value: string): LinkPlatform | null

export function extractUrlFromText(value: string): string

export function assertLinkUrl(value: string): LinkUrlInfo

export function parseCount(value: unknown): number | null

export function parsePublished(value: unknown): string

export function normalizeXhsSource(job: unknown, raw: unknown): Record<string, unknown>

export function normalizeDouyinSource(job: unknown, raw: unknown): Record<string, unknown>

export function linkHealth(): Promise<{ ego: boolean; platforms: LinkPlatform[] }>

export function linkMiddleware(
  req: IncomingMessage,
  res: ServerResponse,
  next: (error?: unknown) => void,
): Promise<void>
