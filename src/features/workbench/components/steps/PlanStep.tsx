import { FileText } from 'lucide-react'
import { Badge, EmptyState, Field, Input, Textarea } from '@/components/ui'
import type { ContentPage, ContentPagePlan } from '@/lib/content/types'
import { PAGE_ROLE_META } from '../PageSequence'

export interface PlanStepProps {
  plan: ContentPagePlan | null
  page: ContentPage | null
  onChange: (patch: Partial<ContentPagePlan>) => void
  disabled?: boolean
}

export function PlanStep({ plan, page, onChange, disabled = false }: PlanStepProps) {
  if (!plan) {
    return (
      <EmptyState
        icon={<FileText className="h-5 w-5" />}
        title="这一页还没有页面规划"
        description="页面规划决定每页承担什么任务。生成或手写规划后，再进入画面脚本。"
      />
    )
  }

  const updateTask = (index: 0 | 1, value: string) => {
    const panelTasks: [string, string] = index === 0 ? [value, plan.panelTasks[1]] : [plan.panelTasks[0], value]
    onChange({ panelTasks })
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        {page ? <Badge tone={PAGE_ROLE_META[page.role].tone}>{PAGE_ROLE_META[page.role].label}</Badge> : null}
        <Badge>第 {page ? page.order + 1 : 1} 页</Badge>
        <span className="text-[11px] text-ink-3">页面规划与剧本不一致时会提示，但不阻止保存。</span>
      </div>

      <Field label="页面主题" htmlFor={`plan-title-${plan.pageId}`}>
        <Input
          id={`plan-title-${plan.pageId}`}
          value={plan.title}
          disabled={disabled}
          placeholder="这一页叫什么"
          onChange={(event) => onChange({ title: event.target.value })}
        />
      </Field>

      <Field label="页面目标" htmlFor={`plan-goal-${plan.pageId}`} hint="一页只完成一个叙事任务。">
        <Textarea
          id={`plan-goal-${plan.pageId}`}
          className="min-h-20"
          value={plan.goal}
          disabled={disabled}
          placeholder="这一页要让读者得到什么信息"
          onChange={(event) => onChange({ goal: event.target.value })}
        />
      </Field>

      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="格 1 任务" htmlFor={`plan-task-1-${plan.pageId}`}>
          <Textarea
            id={`plan-task-1-${plan.pageId}`}
            className="min-h-20"
            value={plan.panelTasks[0]}
            disabled={disabled}
            placeholder="第一个画面承担什么"
            onChange={(event) => updateTask(0, event.target.value)}
          />
        </Field>
        <Field label="格 2 任务" htmlFor={`plan-task-2-${plan.pageId}`}>
          <Textarea
            id={`plan-task-2-${plan.pageId}`}
            className="min-h-20"
            value={plan.panelTasks[1]}
            disabled={disabled}
            placeholder="第二个画面承担什么"
            onChange={(event) => updateTask(1, event.target.value)}
          />
        </Field>
      </div>
    </div>
  )
}
