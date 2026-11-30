import { Badge } from '@/components/ui'
import { cn } from '@/lib/cn'
import type { Skill } from '@/lib/skills'

interface SkillPickerProps {
  skills: Skill[]
  selectedId: string
  onSelect: (id: string) => void
  disabled?: boolean
}

export function SkillPicker({ skills, selectedId, onSelect, disabled = false }: SkillPickerProps) {
  return (
    <aside className="h-fit rounded-xl border border-line bg-panel p-2">
      <div className="flex items-center justify-between px-2 py-1">
        <span className="text-[11px] font-medium uppercase tracking-wide text-ink-3">项目技能</span>
        <Badge>{skills.length}</Badge>
      </div>

      <div className="mt-1 flex flex-col gap-1">
        {skills.map((skill) => {
          const selected = skill.id === selectedId

          return (
            <button
              key={skill.id}
              type="button"
              disabled={disabled}
              onClick={() => onSelect(skill.id)}
              className={cn(
                'flex w-full flex-col gap-1 rounded-lg px-2.5 py-2 text-left transition-colors',
                selected ? 'bg-accent-soft text-accent' : 'text-ink-2 hover:bg-hover',
                disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer',
              )}
            >
              <span className="flex w-full items-center justify-between gap-2">
                <span className="truncate text-xs font-medium">{skill.displayName}</span>
                {skill.inputs.length > 0 ? <Badge>{skill.inputs.length} 项</Badge> : null}
              </span>
              <span className="line-clamp-2 text-[11px] leading-4 text-ink-3">{skill.description || skill.name}</span>
            </button>
          )
        })}
      </div>
    </aside>
  )
}
