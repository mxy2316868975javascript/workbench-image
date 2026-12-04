import { useId } from 'react'
import { Field, Input, Textarea } from '@/components/ui'
import type { ContentScript } from '@/lib/content/types'

export interface ScriptStepProps {
  script: ContentScript
  onChange: (patch: Partial<ContentScript>) => void
  disabled?: boolean
}

export function ScriptStep({ script, onChange, disabled = false }: ScriptStepProps) {
  const prefix = useId()

  return (
    <div className="flex flex-col gap-4">
      <p className="text-[11px] leading-5 text-ink-3">
        剧本只写叙事结构，不写长正文。确认后再进入页面规划，改动会标记后续步骤需复核。
      </p>

      <Field label="选题" htmlFor={`${prefix}-topic`} hint="一句话说清这条图文讲什么。">
        <Input
          id={`${prefix}-topic`}
          value={script.topic}
          disabled={disabled}
          placeholder="例如：错过末班车的人，在空站台上看见另一个自己"
          onChange={(event) => onChange({ topic: event.target.value })}
        />
      </Field>

      <Field label="钩子" htmlFor={`${prefix}-hook`} hint="封面第一眼要让人停下来。">
        <Textarea
          id={`${prefix}-hook`}
          className="min-h-16"
          value={script.hook}
          disabled={disabled}
          placeholder="第一句就抛出的悬念"
          onChange={(event) => onChange({ hook: event.target.value })}
        />
      </Field>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="展开" htmlFor={`${prefix}-body`}>
          <Textarea
            id={`${prefix}-body`}
            className="min-h-24"
            value={script.body}
            disabled={disabled}
            placeholder="中间如何推进"
            onChange={(event) => onChange({ body: event.target.value })}
          />
        </Field>

        <Field label="反转" htmlFor={`${prefix}-turn`}>
          <Textarea
            id={`${prefix}-turn`}
            className="min-h-24"
            value={script.turn}
            disabled={disabled}
            placeholder="信息如何翻面"
            onChange={(event) => onChange({ turn: event.target.value })}
          />
        </Field>

        <Field label="收尾" htmlFor={`${prefix}-ending`}>
          <Textarea
            id={`${prefix}-ending`}
            className="min-h-24"
            value={script.ending}
            disabled={disabled}
            placeholder="最后一格留下什么"
            onChange={(event) => onChange({ ending: event.target.value })}
          />
        </Field>

        <Field label="行动引导" htmlFor={`${prefix}-cta`}>
          <Textarea
            id={`${prefix}-cta`}
            className="min-h-24"
            value={script.cta}
            disabled={disabled}
            placeholder="希望读者评论或收藏的理由"
            onChange={(event) => onChange({ cta: event.target.value })}
          />
        </Field>
      </div>
    </div>
  )
}
