import { Check } from 'lucide-react'
import { Badge } from '../ui'

interface GroupFlowStepperProps {
  itemCount: number
  hasStyle: boolean
  hasIp: boolean
  hasPlan: boolean
  hasVisuals: boolean
  sectionCount: number
  generatedCount: number
}

function scrollToStep(step: number) {
  document.getElementById(`group-step-${step}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

export function GroupFlowStepper({
  itemCount,
  hasStyle,
  hasIp,
  hasPlan,
  hasVisuals,
  sectionCount,
  generatedCount,
}: GroupFlowStepperProps) {
  const styleAndIpDone = hasStyle && hasIp
  const copyAndVisualsDone = hasPlan && hasVisuals
  const currentStep = itemCount === 0 ? 1 : !styleAndIpDone ? 2 : !copyAndVisualsDone ? 3 : 4
  const steps = [
    { n: 1, title: '导入笔记', summary: itemCount > 0 ? `已导入 ${itemCount} 张` : '从小红书或本地添加图片', done: itemCount > 0 },
    {
      n: 2,
      title: '定风格与 IP',
      summary: styleAndIpDone
        ? '纯风格卡和原创 IP 已就绪'
        : hasStyle
          ? hasIp
            ? '风格已生成，等待选择 IP'
            : '风格已生成，去 IP 库创建角色'
          : '整组反推纯风格 + 选择原创 IP',
      done: styleAndIpDone,
    },
    {
      n: 3,
      title: '写文案与画面',
      summary: copyAndVisualsDone
        ? `文章和 ${sectionCount} 段画面方案已完成`
        : hasPlan
          ? '文章已生成，继续生成画面方案'
          : '关键词 → 完整文章 → 每段画面方案',
      done: copyAndVisualsDone,
    },
    {
      n: 4,
      title: '出组图',
      summary: sectionCount > 0 ? `已生成 ${generatedCount}/${sectionCount} 张` : '确认 IP 与样张后生成组图',
      done: sectionCount > 0 && generatedCount === sectionCount,
    },
  ]

  return (
    <div className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
      {steps.map((step) => {
        const current = step.n === currentStep
        return (
          <button
            key={step.n}
            type="button"
            onClick={() => scrollToStep(step.n)}
            className={`min-w-0 rounded-xl border p-3 text-left transition-colors cursor-pointer ${
              current
                ? 'border-accent bg-accent-soft/40'
                : step.done
                  ? 'border-line bg-panel hover:border-accent/60'
                  : 'border-line bg-panel/50 hover:border-accent/40'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span
                className={`flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-medium ${
                  step.done ? 'bg-success text-white' : current ? 'bg-accent text-white' : 'bg-subtle text-ink-3'
                }`}
              >
                {step.done ? <Check className="h-3.5 w-3.5" /> : step.n}
              </span>
              <Badge tone={step.done ? 'success' : current ? 'accent' : 'muted'}>
                {step.done ? '已完成' : current ? '进行中' : '待开始'}
              </Badge>
            </div>
            <div className="mt-2 text-xs font-medium text-ink">{step.title}</div>
            <div className="mt-0.5 truncate text-[11px] text-ink-3">{step.summary}</div>
          </button>
        )
      })}
    </div>
  )
}
