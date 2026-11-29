/** 服装拆解面板共用的小组件 */
import { useEffect, useState } from 'react'
import { Badge } from '../ui'
import { GARMENT_EVIDENCE_LABELS } from '../../lib/garment/spec'
import type { GarmentEvidence } from '../../lib/garment/types'

export function EvidenceBadge({ evidence }: { evidence: GarmentEvidence }) {
  const tone = evidence === 'visible' ? 'success' : evidence === 'inferred' ? 'warn' : 'muted'
  return <Badge tone={tone}>{GARMENT_EVIDENCE_LABELS[evidence]}</Badge>
}

/** 多行文本 ↔ 字符串数组：失焦时提交，避免每次换行都写库 */
export function ListField({
  label,
  hint,
  value,
  onChange,
  rows = 3,
}: {
  label: string
  hint?: string
  value: string[]
  onChange: (next: string[]) => void
  rows?: number
}) {
  const [text, setText] = useState(value.join('\n'))
  useEffect(() => setText(value.join('\n')), [value])
  return (
    <label className="flex flex-col gap-1.5">
      <span className="flex items-baseline justify-between gap-2">
        <span className="shrink-0 text-xs font-medium text-ink-2">{label}</span>
        {hint && <span className="min-w-0 truncate text-right text-[11px] text-ink-3">{hint}</span>}
      </span>
      <textarea
        value={text}
        rows={rows}
        onChange={(event) => setText(event.target.value)}
        onBlur={() => onChange(text.split('\n').map((item) => item.trim()).filter(Boolean))}
        className="resize-y p-2.5 text-[12px]"
      />
    </label>
  )
}

/** 单行文本：失焦提交 */
export function TextField({
  label,
  hint,
  value,
  onChange,
  placeholder,
}: {
  label: string
  hint?: string
  value: string
  onChange: (next: string) => void
  placeholder?: string
}) {
  const [text, setText] = useState(value)
  useEffect(() => setText(value), [value])
  return (
    <label className="flex flex-col gap-1.5">
      <span className="flex items-baseline justify-between gap-2">
        <span className="shrink-0 text-xs font-medium text-ink-2">{label}</span>
        {hint && <span className="min-w-0 truncate text-right text-[11px] text-ink-3">{hint}</span>}
      </span>
      <input
        value={text}
        placeholder={placeholder}
        onChange={(event) => setText(event.target.value)}
        onBlur={() => onChange(text.trim())}
        className="p-2.5 text-[13px]"
      />
    </label>
  )
}
