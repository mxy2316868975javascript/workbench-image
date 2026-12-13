import { WorkflowInspectorSection } from '@/components/workflow/WorkflowInspectorSection'
import { cn } from '@/lib/cn'
import type { DetailEntry, DetailField, DetailSection } from '../workflow/inspector-details'

/** 检查器详情分区：字段行 + 条目卡，长列表由 section 自己折叠。 */
export function DetailSections({ sections, className }: { sections: DetailSection[]; className?: string }) {
  if (sections.length === 0) return null
  return (
    <div className={cn('space-y-4', className)}>
      {sections.map((section) => (
        <WorkflowInspectorSection
          key={section.id}
          title={section.title}
          meta={section.meta}
          collapsible={section.collapsible}
          defaultOpen={section.defaultOpen}
          maxHeightClassName={section.collapsible ? 'max-h-64 overflow-y-auto pr-1' : undefined}
        >
          <div className="space-y-2">
            {section.entries.map((entry, index) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: 详情条目顺序稳定，渲染期不会重排。
              <DetailEntryCard key={`${section.id}-${index}`} entry={entry} />
            ))}
          </div>
        </WorkflowInspectorSection>
      ))}
    </div>
  )
}

function DetailEntryCard({ entry }: { entry: DetailEntry }) {
  if (!entry.heading && entry.fields.length === 0 && !entry.lines?.length) return null
  return (
    <div className="rounded-lg border border-line bg-subtle/25 px-2.5 py-2">
      {entry.heading ? <p className="text-[10px] font-medium text-ink">{entry.heading}</p> : null}
      {entry.fields.map((field) => (
        <DetailFieldRow key={field.label} field={field} />
      ))}
      {entry.lines?.length ? (
        <ul className="mt-1 space-y-0.5">
          {entry.lines.map((line) => (
            <li key={line} className="flex gap-1.5 text-[10px] leading-4 text-ink-2">
              <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-ink-3" />
              <span className="min-w-0 break-words">{line}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}

function DetailFieldRow({ field }: { field: DetailField }) {
  return (
    <div className="mt-1 flex gap-2 text-[10px] leading-4">
      <span className="w-14 shrink-0 text-ink-3">{field.label}</span>
      <span className="min-w-0 whitespace-pre-wrap break-words text-ink-2">{field.value}</span>
    </div>
  )
}
