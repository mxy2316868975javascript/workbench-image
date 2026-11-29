import { Search, X } from 'lucide-react'
import {
  type OperationFilters,
  type OperationFocus,
  type OperationKind,
  type OperationLevel,
  type OperationStatus,
  type OperationWorkspace,
} from '../../lib/operation-log'
import { KIND_LABELS, LEVEL_LABELS, STATUS_LABELS, WORKSPACE_LABELS, shortId } from './labels'

const WORKSPACES: Array<OperationWorkspace | 'all'> = [
  'all',
  'image',
  'manga',
  'reverse',
  'image-reverse',
  'ip',
  'garment',
  'settings',
  'system',
]
const KINDS: Array<OperationKind | 'all'> = ['all', ...(Object.keys(KIND_LABELS) as OperationKind[])]
const STATUSES: Array<OperationStatus | 'all'> = [
  'all',
  'running',
  'success',
  'error',
  'cancelled',
  'interrupted',
  'queued',
]
const LEVELS: Array<OperationLevel | 'all'> = ['all', 'debug', 'info', 'success', 'warn', 'error']

interface Props {
  filters: OperationFilters
  onChange: (filters: OperationFilters) => void
  onReset: () => void
  focus: OperationFocus | null
  onClearFocus: () => void
  shown: number
  total: number
}

export function OperationFiltersBar({ filters, onChange, onReset, focus, onClearFocus, shown, total }: Props) {
  const set = (patch: Partial<OperationFilters>) => onChange({ ...filters, ...patch })
  const isDefault =
    filters.workspace === 'all' &&
    filters.kind === 'all' &&
    filters.status === 'all' &&
    filters.level === 'all' &&
    !filters.search.trim() &&
    !filters.onlyErrors &&
    !focus

  return (
    <div className="flex flex-wrap items-center gap-1.5 border-b border-line px-3 py-1.5">
      <div className="relative min-w-40 flex-1">
        <Search className="pointer-events-none absolute left-2 top-1/2 h-3 w-3 -translate-y-1/2 text-ink-3" />
        <input
          value={filters.search}
          onChange={(event) => set({ search: event.target.value })}
          placeholder="搜索提示词 / 模型 / 错误…"
          className="h-7 w-full pl-7 pr-2 text-[11px]"
        />
      </div>
      <FilterSelect
        value={filters.workspace}
        onChange={(value) => set({ workspace: value as OperationFilters['workspace'] })}
        options={WORKSPACES.map((value) => ({ value, label: value === 'all' ? '全部工作区' : WORKSPACE_LABELS[value] }))}
      />
      <FilterSelect
        value={filters.kind}
        onChange={(value) => set({ kind: value as OperationFilters['kind'] })}
        options={KINDS.map((value) => ({ value, label: value === 'all' ? '全部类型' : KIND_LABELS[value] }))}
      />
      <FilterSelect
        value={filters.status}
        onChange={(value) => set({ status: value as OperationFilters['status'] })}
        options={STATUSES.map((value) => ({ value, label: value === 'all' ? '全部状态' : STATUS_LABELS[value] }))}
      />
      <FilterSelect
        value={filters.level}
        onChange={(value) => set({ level: value as OperationFilters['level'] })}
        options={LEVELS.map((value) => ({ value, label: value === 'all' ? '全部级别' : LEVEL_LABELS[value] }))}
      />
      <label className="flex cursor-pointer items-center gap-1 text-[11px] text-ink-2">
        <input
          type="checkbox"
          checked={filters.onlyErrors}
          onChange={(event) => set({ onlyErrors: event.target.checked })}
          className="accent-[var(--accent)]"
        />
        只看错误
      </label>
      <button
        type="button"
        onClick={onReset}
        disabled={isDefault}
        className="rounded-md px-1.5 py-0.5 text-[11px] text-ink-3 hover:bg-hover hover:text-ink disabled:cursor-not-allowed disabled:opacity-40"
      >
        重置
      </button>
      <span className="ml-auto text-[10px] tabular-nums text-ink-3">
        {shown}/{total}
      </span>
      {focus && <FocusChip focus={focus} onClear={onClearFocus} />}
    </div>
  )
}

function FilterSelect({
  value,
  onChange,
  options,
}: {
  value: string
  onChange: (value: string) => void
  options: Array<{ value: string; label: string }>
}) {
  return (
    <select
      value={value}
      onChange={(event) => onChange(event.target.value)}
      className="h-7 max-w-32 rounded-md border border-line bg-panel px-1.5 text-[11px] text-ink-2"
    >
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  )
}

function FocusChip({ focus, onClear }: { focus: OperationFocus; onClear: () => void }) {
  const [kind, id] = focus.imageId
    ? ['图片', focus.imageId]
    : focus.taskId
      ? ['任务', focus.taskId]
      : focus.projectId
        ? ['项目', focus.projectId]
        : ['条目', focus.itemId ?? '']
  return (
    <span className="flex items-center gap-1 rounded-md bg-accent-soft px-1.5 py-0.5 text-[10px] text-accent">
      {kind} {shortId(id)}
      <button type="button" onClick={onClear} title="清除关联筛选" className="cursor-pointer hover:text-danger">
        <X className="h-3 w-3" />
      </button>
    </span>
  )
}
