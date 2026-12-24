import { WorkflowInspectorSection } from '@/components/workflow/WorkflowInspectorSection'
import { cn } from '@/lib/cn'
import type { DetailEntry, DetailField, DetailSection, DetailTone } from '../workflow/inspector-details'

const LONG_LIST_ENTRIES = 4
const LONG_LIST_LINES = 6

/** 检查器详情分区：字段行 + 条目卡，长列表默认折叠并显示数量。 */
export function DetailSections({ sections }: { sections: DetailSection[] }) {
  if (sections.length === 0) {
    return (
      <p className="rounded-lg border border-dashed border-line bg-subtle/20 px-3 py-2.5 text-[12px] leading-5 text-ink-3">
        暂无详情
      </p>
    )
  }
  return (
    <div className="space-y-5">
      {sections.map((section) => {
        const lineCount = section.entries.reduce((total, entry) => total + (entry.lines?.length ?? 0), 0)
        const isLongList = section.entries.length > LONG_LIST_ENTRIES || lineCount > LONG_LIST_LINES
        const collapsible = section.collapsible === true || isLongList
        // 警告/失败态保持展开，避免语义问题被折叠隐藏。
        const important = section.tone === 'warn' || section.tone === 'danger'
        const defaultOpen = important ? true : isLongList ? false : (section.defaultOpen ?? true)
        const countLines = section.entries.length === 1 && lineCount > 0
        const countLabel = `${countLines ? lineCount : section.entries.length} ${countLines ? '条' : '项'}`
        const meta = section.meta ?? (collapsible ? countLabel : undefined)
        return (
          <WorkflowInspectorSection
            key={section.id}
            title={section.title}
            meta={meta}
            tone={section.tone}
            collapsible={collapsible}
            defaultOpen={defaultOpen}
          >
            <div className="space-y-1.5">
              {section.entries.length === 0 ? (
                <EmptyDetail />
              ) : (
                section.entries.map((entry, index) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: 详情条目顺序稳定，渲染期不会重排。
                  <DetailEntryCard key={`${section.id}-${index}`} entry={entry} tone={section.tone} />
                ))
              )}
            </div>
          </WorkflowInspectorSection>
        )
      })}
    </div>
  )
}

function EmptyDetail() {
  return (
    <p className="rounded-lg border border-dashed border-line bg-subtle/20 px-3 py-2.5 text-[12px] leading-5 text-ink-3">
      暂无详情
    </p>
  )
}

function DetailEntryCard({ entry, tone }: { entry: DetailEntry; tone?: DetailTone }) {
  const hasFields = entry.fields.length > 0
  const hasLines = Boolean(entry.lines?.length)
  const hasBody = hasFields || hasLines

  if (!entry.heading && !hasBody) {
    return (
      <div className="rounded-lg border border-dashed border-line bg-subtle/25 px-3 py-2.5">
        <p className="text-[12px] leading-5 text-ink-3">暂无详情</p>
      </div>
    )
  }

  return (
    <div className="rounded-lg border border-line bg-subtle/25 px-3 py-2.5">
      {entry.heading ? (
        <p
          className={cn(
            'text-[13px] font-semibold leading-5 text-ink',
            hasBody && 'mb-2 border-b border-line/70 pb-1.5',
          )}
        >
          {entry.heading}
        </p>
      ) : null}
      {hasFields ? (
        <div className="space-y-1">
          {entry.fields.map((field) => (
            <DetailFieldRow key={field.label} field={field} />
          ))}
        </div>
      ) : null}
      {hasLines ? (
        <ul className={cn('space-y-1', hasFields && 'mt-1.5')}>
          {entry.lines?.map((line) => (
            <li key={line} className={cn('flex gap-2 text-[12px] leading-5', lineToneClass(tone))}>
              <span className={cn('mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full', bulletToneClass(tone))} />
              <span className="min-w-0 break-words">{line}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {!hasBody ? <p className="mt-1 text-[12px] leading-5 text-ink-3">暂无详情</p> : null}
    </div>
  )
}

function DetailFieldRow({ field }: { field: DetailField }) {
  const value = field.value || '无'
  return (
    <div className="grid grid-cols-[72px_minmax(0,1fr)] items-start gap-x-2 text-[12px] leading-5">
      <span className="text-ink-3">{field.label}</span>
      <span
        className={cn(
          'min-w-0 text-ink',
          field.mono ? 'font-mono tabular-nums break-all' : 'whitespace-pre-wrap break-words',
          field.tone === 'warn' && 'text-warn',
          field.tone === 'danger' && 'text-danger',
          field.tone === 'success' && 'text-success',
        )}
      >
        {value}
      </span>
    </div>
  )
}

function lineToneClass(tone?: DetailTone): string {
  if (tone === 'warn') return 'text-warn'
  if (tone === 'danger') return 'text-danger'
  return 'text-ink-2'
}

function bulletToneClass(tone?: DetailTone): string {
  if (tone === 'warn') return 'bg-warn'
  if (tone === 'danger') return 'bg-danger'
  if (tone === 'success') return 'bg-success'
  return 'bg-ink-3'
}
