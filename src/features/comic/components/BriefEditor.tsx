import { useState } from 'react'
import { Field, Input } from '@/components/ui'
import type { ContentBrief } from '@/lib/comic'

interface BriefEditorProps {
  brief: ContentBrief
  onChange: (brief: ContentBrief) => void
}

function KeywordRow({ label, items }: { label: string; items: string[] }) {
  if (items.length === 0) return null
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="text-[10px] text-ink-3">{label}</span>
      {items.map((item) => (
        <span key={item} className="rounded bg-panel px-1.5 py-0.5 text-[10px] text-ink-2">
          {item}
        </span>
      ))}
    </div>
  )
}

export function BriefEditor({ brief, onChange }: BriefEditorProps) {
  const [keywordInput, setKeywordInput] = useState<string | null>(null)
  const update = (patch: Partial<ContentBrief>) => onChange({ ...brief, ...patch })
  const distribution = brief.distribution
  const updateDistribution = (patch: Partial<NonNullable<ContentBrief['distribution']>>) => {
    if (!distribution) return
    update({ distribution: { ...distribution, ...patch } })
  }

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

      {distribution ? (
        <div className="space-y-2.5 rounded-lg border border-line bg-subtle/30 p-2.5 sm:col-span-2">
          <p className="text-[11px] font-medium text-ink">分发关键词</p>
          <KeywordRow label="人群词" items={distribution.audienceKeywords} />
          <KeywordRow label="场景词" items={distribution.sceneKeywords} />
          <KeywordRow label="品类词" items={distribution.categoryKeywords} />
          <Field label="争议点" htmlFor="comic-brief-tension">
            <Input
              id="comic-brief-tension"
              maxLength={120}
              value={distribution.tension}
              onChange={(event) => updateDistribution({ tension: event.target.value })}
              placeholder="这篇的反常识点或可讨论点"
            />
          </Field>
          <Field label="互动问题" htmlFor="comic-brief-interaction">
            <Input
              id="comic-brief-interaction"
              maxLength={120}
              value={distribution.interactionQuestion}
              onChange={(event) => updateDistribution({ interactionQuestion: event.target.value })}
              placeholder="结尾用来引导评论的问题"
            />
          </Field>
        </div>
      ) : null}
    </div>
  )
}
