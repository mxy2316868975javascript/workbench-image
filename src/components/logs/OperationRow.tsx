import { useState } from 'react'
import {
  AlertCircle,
  AlertTriangle,
  Ban,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock3,
  Copy,
  Loader2,
} from 'lucide-react'
import type { OperationEvent, OperationLevel, OperationRecord, OperationStatus } from '../../lib/operation-log'
import { copyText } from '../../lib/clipboard'
import { Badge, Button, ProgressBar } from '../ui'
import {
  KIND_LABELS,
  LEVEL_LABELS,
  STATUS_LABELS,
  STATUS_TONES,
  WORKSPACE_LABELS,
  formatDuration,
  formatTime,
  formatTokens,
  shortId,
} from './labels'

const LEVEL_RANK: Record<OperationLevel, number> = {
  debug: 0,
  info: 1,
  success: 2,
  warn: 3,
  error: 4,
}

interface Props {
  operation: OperationRecord
  expanded: boolean
  levelFilter: OperationLevel | 'all'
  onToggle: (id: string) => void
}

export function OperationRow({ operation, expanded, levelFilter, onToggle }: Props) {
  const [copied, setCopied] = useState<string | null>(null)
  const duration = formatDuration(operation.durationMs)
  const tokens = formatTokens(operation.result?.usage)
  const events = levelFilter === 'all'
    ? operation.events
    : operation.events.filter((event) => LEVEL_RANK[event.level] >= LEVEL_RANK[levelFilter])

  const copy = async (key: string, value: string | undefined) => {
    if (!value) return
    if (await copyText(value)) {
      setCopied(key)
      window.setTimeout(() => setCopied((current) => (current === key ? null : current)), 1500)
    }
  }

  return (
    <article className={`rounded-lg border ${operation.status === 'error' ? 'border-danger/30' : 'border-line'} bg-panel`}>
      <div
        role="button"
        tabIndex={0}
        aria-expanded={expanded}
        onClick={() => onToggle(operation.id)}
        onKeyDown={(event) => {
          if (event.target !== event.currentTarget) return
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault()
            onToggle(operation.id)
          }
        }}
        className="flex w-full cursor-pointer items-start gap-2 px-2.5 py-2 text-left transition-colors hover:bg-hover/60"
      >
        <StatusIcon status={operation.status} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="truncate text-[11px] font-medium text-ink">{operation.title}</span>
            <Badge tone={STATUS_TONES[operation.status]}>{STATUS_LABELS[operation.status]}</Badge>
            <Badge tone="accent">{KIND_LABELS[operation.kind]}</Badge>
            {operation.attempt && operation.attempt > 1 && <Badge tone="warn">第 {operation.attempt} 次</Badge>}
            {operation.streaming && operation.status === 'running' && (
              <span className="flex items-center gap-1 text-[10px] text-accent">
                <Loader2 className="h-2.5 w-2.5 animate-spin" /> 流式
              </span>
            )}
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-ink-3">
            <span>{WORKSPACE_LABELS[operation.workspace]}</span>
            {operation.model && <span className="truncate">{operation.model}</span>}
            {operation.endpoint && <span className="truncate">{operation.endpoint}</span>}
            {duration && <span>{duration}</span>}
            {tokens && <span>{tokens}</span>}
            {operation.result?.finishReason && <span>finish: {operation.result.finishReason}</span>}
            {operation.ttfbMs !== undefined && <span>首包 {formatDuration(operation.ttfbMs)}</span>}
            <span>{formatTime(operation.startedAt)}</span>
          </div>
          <LinkChips operation={operation} onCopy={(value) => void copy(`link:${value}`, value)} copied={copied} />
        </div>
        <span className="mt-0.5 shrink-0 text-ink-3">
          {expanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
        </span>
      </div>

      {(operation.status === 'running' || operation.status === 'queued') && (
        <div className="px-2.5 pb-1.5">
          <ProgressBar value={operation.progress?.value ?? 0} />
          <div className="mt-0.5 text-[10px] text-ink-3">
            {operation.progress?.value ?? 0}% · {operation.progress?.phase ?? '排队中'}
          </div>
        </div>
      )}

      {operation.error && (
        <div className="mx-2.5 mb-1.5 flex items-start justify-between gap-2 rounded-md bg-danger-soft px-2 py-1.5 text-[10px] text-danger">
          <span className="min-w-0 break-words">
            {operation.error.message}
            {operation.error.httpStatus ? ` · HTTP ${operation.error.httpStatus}` : ''}
            {operation.error.code ? ` · ${operation.error.code}` : ''}
          </span>
          <button
            type="button"
            onClick={() => void copy('error', operation.error?.message)}
            title="复制错误"
            className="shrink-0 cursor-pointer text-danger/70 hover:text-danger"
          >
            {copied === 'error' ? '已复制' : <Copy className="h-3 w-3" />}
          </button>
        </div>
      )}

      {expanded && (
        <div className="space-y-2 border-t border-line px-2.5 py-2">
          {operation.request?.preview && (
            <PreviewBlock
              label="请求预览"
              value={operation.request.preview}
              extra={[
                operation.request.chars !== undefined ? `${operation.request.chars} 字符` : '',
                operation.request.refCount ? `${operation.request.refCount} 张参考` : '',
                operation.request.maxTokens ? `max_tokens ${operation.request.maxTokens}` : '',
              ].filter(Boolean).join(' · ')}
              copied={copied === 'request'}
              onCopy={() => void copy('request', operation.request?.preview)}
            />
          )}
          {operation.result?.preview && (
            <PreviewBlock
              label="结果预览"
              value={operation.result.preview}
              extra={[
                operation.result.contentChars !== undefined ? `${operation.result.contentChars} 字符` : '',
                operation.result.imageCount ? `${operation.result.imageCount} 张图` : '',
                operation.result.width && operation.result.height ? `${operation.result.width}×${operation.result.height}` : '',
              ].filter(Boolean).join(' · ')}
              copied={copied === 'result'}
              onCopy={() => void copy('result', operation.result?.preview)}
            />
          )}

          <div>
            <div className="mb-1 flex items-center justify-between gap-2">
              <span className="text-[10px] font-medium text-ink-2">事件（{events.length}）</span>
              <Button
                variant="ghost"
                size="xs"
                onClick={() => void copy('operation', JSON.stringify(operation, null, 2))}
              >
                {copied === 'operation' ? '已复制' : '复制 JSON'}
              </Button>
            </div>
            {events.length === 0 ? (
              <p className="py-2 text-[10px] text-ink-3">当前级别没有事件</p>
            ) : (
              <div className="space-y-1">
                {events.map((event) => (
                  <EventRow key={event.id} event={event} />
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </article>
  )
}

function StatusIcon({ status }: { status: OperationStatus }) {
  if (status === 'running' || status === 'queued') return <Loader2 className="mt-0.5 h-3.5 w-3.5 shrink-0 animate-spin text-accent" />
  if (status === 'success') return <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success" />
  if (status === 'error') return <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-danger" />
  if (status === 'interrupted') return <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warn" />
  if (status === 'cancelled') return <Ban className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ink-3" />
  return <Clock3 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ink-3" />
}

function LinkChips({
  operation,
  onCopy,
  copied,
}: {
  operation: OperationRecord
  onCopy: (value: string) => void
  copied: string | null
}) {
  const links = operation.links
  if (!links) return null
  const entries = [
    links.taskId ? ['任务', links.taskId] : null,
    links.imageId ? ['图片', links.imageId] : null,
    links.projectId ? ['项目', links.projectId] : null,
    links.itemId ? ['条目', links.itemId] : null,
    links.characterId ? ['角色', links.characterId] : null,
    links.sceneId ? ['分镜', links.sceneId] : null,
    links.ipId ? ['IP', links.ipId] : null,
  ].filter((entry): entry is [string, string] => !!entry)
  if (entries.length === 0) return null
  return (
    <div className="mt-1 flex flex-wrap gap-1">
      {entries.map(([label, value]) => (
        <button
          key={`${label}:${value}`}
          type="button"
          onClick={(event) => {
            event.stopPropagation()
            onCopy(value)
          }}
          title={`复制${label} ID`}
          className="rounded bg-subtle px-1 py-0.5 text-[9px] text-ink-3 hover:bg-accent-soft hover:text-accent"
        >
          {label} {shortId(value)}
          {copied === `link:${value}` ? ' ✓' : ''}
        </button>
      ))}
    </div>
  )
}

function PreviewBlock({
  label,
  value,
  extra,
  copied,
  onCopy,
}: {
  label: string
  value: string
  extra?: string
  copied: boolean
  onCopy: () => void
}) {
  return (
    <div className="rounded-md border border-line bg-subtle/30 px-2 py-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px] font-medium text-ink-2">{label}</span>
        <span className="flex items-center gap-2">
          {extra && <span className="text-[9px] text-ink-3">{extra}</span>}
          <button type="button" onClick={onCopy} title={`复制${label}`} className="text-ink-3 hover:text-accent">
            {copied ? '已复制' : <Copy className="h-3 w-3" />}
          </button>
        </span>
      </div>
      <p className="mt-1 break-words text-[10px] leading-relaxed text-ink-2">{value}</p>
    </div>
  )
}

function EventRow({ event }: { event: OperationEvent }) {
  return (
    <div className="flex items-start gap-1.5 rounded px-1 py-0.5 hover:bg-hover/40">
      <span className="shrink-0 tabular-nums text-[9px] text-ink-3">{formatTime(event.t)}</span>
      <span
        className={`mt-1 h-1.5 w-1.5 shrink-0 rounded-full ${
          event.level === 'error'
            ? 'bg-danger'
            : event.level === 'warn'
              ? 'bg-warn'
              : event.level === 'success'
                ? 'bg-success'
                : event.level === 'debug'
                  ? 'bg-ink-3/50'
                  : 'bg-ink-3'
        }`}
      />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[9px] font-medium text-ink-2">{event.phase}</span>
          {event.level === 'warn' || event.level === 'error' ? (
            <span className={`text-[9px] ${event.level === 'error' ? 'text-danger' : 'text-warn'}`}>
              {LEVEL_LABELS[event.level]}
            </span>
          ) : null}
          <span className="break-words text-[10px] text-ink-2">{event.message}</span>
        </div>
        {event.data && (
          <div className="mt-0.5 flex flex-wrap gap-1">
            {Object.entries(event.data).map(([key, value]) => (
              <span key={key} className="rounded bg-subtle px-1 py-0.5 text-[9px] text-ink-3">
                {key}: {String(value)}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
