/** 展示层时间格式化：统一本地时区、24 小时制和非法值兜底；不影响存储的 ISO/版本比较。 */

export type DateTimeInput = string | number | Date | null | undefined

export interface DateTimeFormatOptions {
  locale?: string
  timeZone?: string
  /** 非空但无法解析时的兜底文案，默认 — */
  fallback?: string
}

const DATE_ONLY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/

function emptyValue(value: DateTimeInput): boolean {
  return value === null || value === undefined || (typeof value === 'string' && value.trim() === '')
}

function parseLocalDateOnly(value: string): Date | null {
  const match = DATE_ONLY_PATTERN.exec(value.trim())
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const date = new Date(year, month - 1, day)
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return null
  return date
}

function parseDate(value: DateTimeInput): Date | null {
  if (value === null || value === undefined) return null
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return null
    const date = new Date(value)
    return Number.isNaN(date.getTime()) ? null : date
  }
  const text = value.trim()
  if (!text) return null
  const localDate = parseLocalDateOnly(text)
  if (localDate) return localDate
  const date = new Date(text)
  return Number.isNaN(date.getTime()) ? null : date
}

function dateParts(
  date: Date,
  fields: Intl.DateTimeFormatOptions,
  options: DateTimeFormatOptions,
): Record<string, string> {
  const formatter = new Intl.DateTimeFormat(options.locale ?? 'zh-CN', {
    timeZone: options.timeZone,
    hourCycle: 'h23',
    ...fields,
  })
  const parts: Record<string, string> = {}
  for (const part of formatter.formatToParts(date)) {
    if (part.type !== 'literal') parts[part.type] = part.value
  }
  return parts
}

function formatWith(
  value: DateTimeInput,
  fields: Intl.DateTimeFormatOptions,
  render: (parts: Record<string, string>) => string,
  options: DateTimeFormatOptions,
): string {
  if (emptyValue(value)) return ''
  if (typeof value === 'string' && DATE_ONLY_PATTERN.test(value.trim())) {
    const local = parseLocalDateOnly(value)
    if (!local) return options.fallback ?? '—'
    if (!('hour' in fields)) {
      return `${String(local.getFullYear())}/${String(local.getMonth() + 1).padStart(2, '0')}/${String(local.getDate()).padStart(2, '0')}`
    }
    return render(dateParts(local, fields, options))
  }
  const date = parseDate(value)
  if (!date) return options.fallback ?? '—'
  return render(dateParts(date, fields, options))
}

/** 详情/元信息：YYYY/MM/DD HH:mm:ss（本地时间）。 */
export function formatDateTime(value: DateTimeInput, options: DateTimeFormatOptions = {}): string {
  return formatWith(
    value,
    { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' },
    (parts) => `${parts.year}/${parts.month}/${parts.day} ${parts.hour}:${parts.minute}:${parts.second}`,
    options,
  )
}

/** 纯日期：YYYY/MM/DD；YYYY-MM-DD 按本地日历日期保留原日，避免 UTC 偏移。 */
export function formatDateOnly(value: DateTimeInput, options: DateTimeFormatOptions = {}): string {
  return formatWith(
    value,
    { year: 'numeric', month: '2-digit', day: '2-digit' },
    (parts) => `${parts.year}/${parts.month}/${parts.day}`,
    options,
  )
}

/** 列表/历史：MM-DD HH:mm。 */
export function formatShortDateTime(value: DateTimeInput, options: DateTimeFormatOptions = {}): string {
  return formatWith(
    value,
    { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' },
    (parts) => `${parts.month}-${parts.day} ${parts.hour}:${parts.minute}`,
    options,
  )
}

/** 活动面板时刻：HH:mm:ss。 */
export function formatTimeOnly(value: DateTimeInput, options: DateTimeFormatOptions = {}): string {
  return formatWith(
    value,
    { hour: '2-digit', minute: '2-digit', second: '2-digit' },
    (parts) => `${parts.hour}:${parts.minute}:${parts.second}`,
    options,
  )
}

/**
 * 版本字段展示：contentVersion/analysisVersion 等常存 ISO 时间快照，格式化成本地时间；
 * coverVersion/sampleVersion 等真正 hash 或历史 'v1' 原样保留。
 */
export function formatVersionStamp(value: unknown, options: DateTimeFormatOptions = {}): string {
  if (value === null || value === undefined) return ''
  if (typeof value !== 'string') return String(value)
  const text = value.trim()
  if (!text) return ''
  if (!/^\d{4}-\d{2}-\d{2}T/.test(text)) return text
  return formatDateTime(text, options)
}

/** 本地日历日期 YYYY-MM-DD，用于文件名和日期计算，避免 toISOString 的 UTC 偏移。 */
export function localDateIso(date: Date = new Date()): string {
  const safe = Number.isNaN(date.getTime()) ? new Date() : date
  const year = safe.getFullYear()
  const month = String(safe.getMonth() + 1).padStart(2, '0')
  const day = String(safe.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}
