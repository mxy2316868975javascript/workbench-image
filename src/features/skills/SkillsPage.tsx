import { useState } from 'react'
import { Badge, EmptyState } from '@/components/ui'
import { useChatStream } from '@/hooks'
import { describeEndpoint, ENDPOINTS, isEndpointConfigured } from '@/lib/endpoints'
import { initialSkillValues, type SkillIssue, skillCatalog } from '@/lib/skills'
import { SkillPicker } from './components/SkillPicker'
import { SkillRunner } from './components/SkillRunner'

function IssuesPanel({ issues }: { issues: SkillIssue[] }) {
  if (issues.length === 0) return null

  return (
    <section className="rounded-xl border border-line bg-warn-soft px-4 py-3">
      <p className="text-xs font-medium text-warn">有 {issues.length} 个 skill 未加载</p>
      <ul className="mt-1 space-y-1 text-[11px] leading-5 text-ink-2">
        {issues.map((issue) => (
          <li key={`${issue.source}:${issue.message}`}>
            <span className="font-mono">{issue.source}</span>：{issue.message}
          </li>
        ))}
      </ul>
    </section>
  )
}

export function SkillsPage() {
  const skills = skillCatalog.skills
  const issues = skillCatalog.issues
  const text = ENDPOINTS.text
  const configured = isEndpointConfigured(text)

  const [selectedId, setSelectedId] = useState(skills[0]?.id ?? '')
  const selected = skills.find((skill) => skill.id === selectedId) ?? skills[0]
  const [values, setValues] = useState<Record<string, string>>(() => (selected ? initialSkillValues(selected) : {}))
  const [selectedRefs, setSelectedRefs] = useState<string[]>([])
  const chat = useChatStream()

  const handleSelect = (id: string) => {
    if (chat.isStreaming || id === selectedId) return

    const next = skills.find((skill) => skill.id === id)
    if (!next) return

    chat.reset()
    setSelectedId(id)
    setValues(initialSkillValues(next))
    setSelectedRefs([])
  }

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-5 px-6 py-8">
      <header className="space-y-1.5">
        <div className="flex items-center gap-2">
          <h1 className="text-xl font-semibold text-ink">技能</h1>
          <Badge>{skills.length} 个</Badge>
        </div>
        <p className="max-w-3xl text-xs leading-5 text-ink-3">
          skills/ 目录下的 SKILL.md 作为 system prompt，勾选的 references 追加到 system，走 .env 里的 VITE_TEXT_*
          端点。浏览器不执行 scripts/。
        </p>
      </header>

      <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-panel px-4 py-3">
        <div className="flex min-w-0 flex-wrap items-center gap-2 text-xs">
          <Badge tone={configured ? 'success' : 'warn'}>{configured ? 'env 已配置' : 'env 未配置'}</Badge>
          <span className="max-w-52 truncate text-ink-2">{describeEndpoint(text.baseUrl)}</span>
          <span className="text-ink-3">·</span>
          <span className="max-w-40 truncate text-ink-2">{text.model || '未填写文本模型'}</span>
        </div>
        <span className="text-[11px] text-ink-3">来自 VITE_TEXT_*</span>
      </section>

      <p className="text-[11px] leading-5 text-ink-3">
        端点和 Key 只在 .env 配置，页面不可编辑；开发/预览代理会按 RELAY_TARGET_TEXT 转发并注入 Authorization。
      </p>

      {!configured ? (
        <p className="rounded-lg border border-line bg-warn-soft px-3 py-2 text-[11px] leading-5 text-warn">
          请在 .env 设置 VITE_TEXT_BASE_URL、VITE_TEXT_MODEL，以及 RELAY_TARGET_TEXT 和 VITE_TEXT_API_KEY（代理注入）。
        </p>
      ) : null}

      <IssuesPanel issues={issues} />

      {skills.length === 0 ? (
        <EmptyState
          title="还没有项目 skill"
          description="在仓库根目录 skills/<id>/SKILL.md 新建 skill，刷新后会自动出现在这里。当前加载器只读一层目录。"
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-[260px_minmax(0,1fr)]">
          <SkillPicker
            skills={skills}
            selectedId={selected?.id ?? ''}
            onSelect={handleSelect}
            disabled={chat.isStreaming}
          />

          {selected ? (
            <SkillRunner
              key={selected.id}
              skill={selected}
              values={values}
              onValuesChange={setValues}
              selectedRefs={selectedRefs}
              onSelectedRefsChange={setSelectedRefs}
              chat={chat}
              endpoint={{ baseUrl: text.baseUrl, apiKey: '' }}
              defaultModel={text.model}
              disabled={!configured}
            />
          ) : null}
        </div>
      )}
    </div>
  )
}
