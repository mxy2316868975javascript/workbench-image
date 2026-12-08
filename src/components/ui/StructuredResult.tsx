/** 结构化结果展示：对象按键值、数组按条目渲染，长文本和原始 JSON 可展开。 */

import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'

type Tone = 'default' | 'danger' | 'muted'

export interface StructuredResultProps {
  value: unknown
  tone?: Tone
  emptyText?: string
  className?: string
  maxItems?: number
  showRaw?: boolean
}

const TONE_TEXT: Record<Tone, string> = {
  default: 'text-ink-2',
  danger: 'text-danger',
  muted: 'text-ink-3',
}

const TONE_KEY: Record<Tone, string> = {
  default: 'text-ink-3',
  danger: 'text-danger/80',
  muted: 'text-ink-3',
}

const TONE_BORDER: Record<Tone, string> = {
  default: 'border-line',
  danger: 'border-danger/30',
  muted: 'border-line',
}

const TONE_BG: Record<Tone, string> = {
  default: 'bg-subtle/35',
  danger: 'bg-danger-soft/35',
  muted: 'bg-subtle/20',
}

const KEY_LABELS: Record<string, string> = {
  message: '信息',
  error: '错误',
  detail: '详情',
  details: '详情',
  reason: '原因',
  summary: '摘要',
  status: '状态',
  code: '代码',
  type: '类型',
  kind: '类型',
  model: '模型',
  url: '地址',
  path: '路径',
  count: '数量',
  total: '总数',
  done: '已完成',
  requestId: '请求 ID',
  request_id: '请求 ID',
  durationMs: '耗时',
  elapsedMs: '耗时',
  prompt: '提示词',
  negativePrompt: '负向词',
  negative_prompt: '负向词',
  seed: 'seed',
  size: '尺寸',
  quality: '质量',
  images: '图片',
  data: '数据',
  warnings: '警告',
}

const PRIMARY_KEYS = new Set([
  'message',
  'error',
  'detail',
  'details',
  'reason',
  'summary',
  'status',
  'code',
  'kind',
  'type',
  'requestId',
  'request_id',
])

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value) && !(value instanceof Date)
}

function isEmpty(value: unknown): boolean {
  return value === null || value === undefined || (typeof value === 'string' && value.trim() === '')
}

function formatKey(key: string): string {
  return KEY_LABELS[key] ?? key
}

function itemKey(item: unknown, index: number): string {
  if (isPlainObject(item)) {
    const id = item.id ?? item.key ?? item.name
    if (typeof id === 'string' || typeof id === 'number') return String(id)
  }
  return `item-${index}`
}

function rawJson(value: unknown): string | null {
  try {
    const text = JSON.stringify(value, null, 2)
    if (!text) return null
    return text.length > 4000 ? `${text.slice(0, 4000)}\n…` : text
  } catch {
    return null
  }
}

function Scalar({ value }: { value: string | number | boolean | bigint }): ReactNode {
  if (typeof value === 'string') {
    if (value.length > 600) {
      return (
        <details className="min-w-0">
          <summary className="cursor-pointer whitespace-pre-wrap break-words text-[11px] leading-5">
            {value.slice(0, 300)}…
          </summary>
          <p className="mt-1 whitespace-pre-wrap break-words text-[11px] leading-5">{value}</p>
        </details>
      )
    }
    return <span className="whitespace-pre-wrap break-words">{value}</span>
  }
  return <span className="font-mono tabular-nums">{String(value)}</span>
}

function ObjectRows({
  value,
  depth,
  tone,
  maxItems,
}: {
  value: Record<string, unknown>
  depth: number
  tone: Tone
  maxItems: number
}): ReactNode {
  const entries = Object.entries(value).filter(([, item]) => !isEmpty(item))
  if (entries.length === 0) return <span className="text-ink-3">—</span>

  const ordered = [...entries].sort(
    ([left], [right]) => Number(PRIMARY_KEYS.has(right)) - Number(PRIMARY_KEYS.has(left)),
  )
  const renderRow = ([key, item]: [string, unknown]) => (
    <div
      key={key}
      className="grid grid-cols-[minmax(3.5rem,auto)_minmax(0,1fr)] items-start gap-2 rounded-md px-1.5 py-1 even:bg-subtle/25"
    >
      <span className={cn('pt-0.5 text-[10px] leading-4', TONE_KEY[tone], PRIMARY_KEYS.has(key) && 'font-semibold')}>
        {formatKey(key)}
      </span>
      <div className="min-w-0">
        <StructuredNode value={item} depth={depth + 1} tone={tone} maxItems={maxItems} />
      </div>
    </div>
  )

  return (
    <div className={cn('space-y-0.5', depth > 0 && 'rounded-md border p-1.5', TONE_BORDER[tone], TONE_BG[tone])}>
      {ordered.slice(0, maxItems).map(renderRow)}
      {ordered.length > maxItems ? (
        <details className="px-1.5 pt-1">
          <summary className="cursor-pointer text-[10px] text-ink-3">还有 {ordered.length - maxItems} 项</summary>
          <div className="mt-1 space-y-0.5">{ordered.slice(maxItems).map(renderRow)}</div>
        </details>
      ) : null}
    </div>
  )
}

function ArrayRows({
  value,
  depth,
  tone,
  maxItems,
}: {
  value: unknown[]
  depth: number
  tone: Tone
  maxItems: number
}): ReactNode {
  if (value.length === 0) return <span className="text-ink-3">—</span>

  if (value.every((item) => typeof item === 'string' || typeof item === 'number' || typeof item === 'boolean')) {
    const counts = new Map<string, number>()
    const visible = value.slice(0, maxItems).map((item) => {
      const base = `${typeof item}:${String(item)}`
      const occurrence = counts.get(base) ?? 0
      counts.set(base, occurrence + 1)
      return { key: `${base}:${occurrence}`, item }
    })
    return (
      <div className="flex flex-wrap gap-1">
        {visible.map(({ key, item }) => (
          <span
            key={key}
            className={cn('rounded border px-1.5 py-0.5 text-[10px] leading-4', TONE_BORDER[tone], TONE_BG[tone])}
          >
            {String(item)}
          </span>
        ))}
        {value.length > maxItems ? (
          <span className="text-[10px] leading-4 text-ink-3">还有 {value.length - maxItems} 项</span>
        ) : null}
      </div>
    )
  }

  return (
    <div className="space-y-1.5">
      {value.slice(0, maxItems).map((item, index) => (
        <div key={itemKey(item, index)} className={cn('rounded-md border p-2', TONE_BORDER[tone], TONE_BG[tone])}>
          <p className="mb-1 text-[10px] text-ink-3">第 {index + 1} 项</p>
          <StructuredNode value={item} depth={depth + 1} tone={tone} maxItems={maxItems} />
        </div>
      ))}
      {value.length > maxItems ? (
        <p className="text-[10px] leading-4 text-ink-3">还有 {value.length - maxItems} 项，见原始 JSON。</p>
      ) : null}
    </div>
  )
}

function StructuredNode({
  value,
  depth,
  tone,
  maxItems,
}: {
  value: unknown
  depth: number
  tone: Tone
  maxItems: number
}): ReactNode {
  if (isEmpty(value)) return <span className="text-ink-3">—</span>
  if (Array.isArray(value)) return <ArrayRows value={value} depth={depth} tone={tone} maxItems={maxItems} />
  if (isPlainObject(value)) {
    if (depth > 2) {
      const json = rawJson(value)
      return json ? (
        <pre className="max-h-40 overflow-auto whitespace-pre-wrap break-words font-mono text-[10px] leading-4">
          {json}
        </pre>
      ) : (
        <span className="text-ink-3">—</span>
      )
    }
    return <ObjectRows value={value} depth={depth} tone={tone} maxItems={maxItems} />
  }
  return <Scalar value={value as string | number | boolean | bigint} />
}

export function StructuredResult({
  value,
  tone = 'default',
  emptyText = '暂无结果',
  className,
  maxItems = 12,
  showRaw = true,
}: StructuredResultProps) {
  if (isEmpty(value)) return <p className={cn('text-[11px] leading-5', TONE_TEXT[tone], className)}>{emptyText}</p>

  const raw = showRaw && (Array.isArray(value) || isPlainObject(value)) ? rawJson(value) : null
  return (
    <div className={cn('text-[11px] leading-5', TONE_TEXT[tone], className)}>
      <StructuredNode value={value} depth={0} tone={tone} maxItems={maxItems} />
      {raw ? (
        <details className="mt-2">
          <summary className="cursor-pointer text-[10px] text-ink-3">原始 JSON</summary>
          <pre className="mt-1 max-h-48 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-line bg-subtle/55 px-2.5 py-2 font-mono text-[10px] leading-4 text-ink-2">
            {raw}
          </pre>
        </details>
      ) : null}
    </div>
  )
}
