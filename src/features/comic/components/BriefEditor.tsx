import { useState } from 'react'
import { Field, Input } from '@/components/ui'
import type { ContentBrief } from '@/lib/comic'

interface BriefEditorProps {
  brief: ContentBrief
  onChange: (brief: ContentBrief) => void
}

export function BriefEditor({ brief, onChange }: BriefEditorProps) {
  const [keywordInput, setKeywordInput] = useState<string | null>(null)
  const update = (patch: Partial<ContentBrief>) => onChange({ ...brief, ...patch })

  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="sm:col-span-2">
        <Field label="核心观点" htmlFor="comic-brief-claim">
          <Input
            id="comic-brief-claim"
            maxLength={200}
            value={brief.claim}
            onChange={(event) => update({ claim: event.target.value })}
            placeholder="一句话说清这篇要讲什么"
          />
        </Field>
      </div>

      <Field label="目标读者" htmlFor="comic-brief-audience">
        <Input
          id="comic-brief-audience"
          maxLength={200}
          value={brief.audience}
          onChange={(event) => update({ audience: event.target.value })}
          placeholder="谁会觉得这页在说自己"
        />
      </Field>

      <Field label="主要情绪" htmlFor="comic-brief-emotion">
        <Input
          id="comic-brief-emotion"
          maxLength={120}
          value={brief.emotion}
          onChange={(event) => update({ emotion: event.target.value })}
          placeholder="被理解 / 被提醒 / 松一口气"
        />
      </Field>

      <div className="sm:col-span-2">
        <Field label="行动建议" htmlFor="comic-brief-action">
          <Input
            id="comic-brief-action"
            maxLength={200}
            value={brief.action}
            onChange={(event) => update({ action: event.target.value })}
            placeholder="希望读者看完做的一件事"
          />
        </Field>
      </div>

      <div className="sm:col-span-2">
        <Field label="关键词" hint="用逗号、顿号或空格分隔" htmlFor="comic-brief-keywords">
          <Input
            id="comic-brief-keywords"
            value={keywordInput ?? brief.keywords.join('、')}
            onBlur={() => setKeywordInput(null)}
            onChange={(event) => {
              setKeywordInput(event.target.value)
              update({
                keywords: event.target.value
                  .split(/[、,，\s]+/)
                  .filter(Boolean)
                  .slice(0, 8),
              })
            }}
            placeholder="焦虑、信号、身体反应"
          />
        </Field>
      </div>
    </div>
  )
}
