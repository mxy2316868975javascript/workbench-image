/** 第 1 步：选择风格与能力路由。 */
import { Check, ShieldAlert } from 'lucide-react'
import { ipStudioStore, useIpStudioSelector } from '../../store/ipStudioStore'
import { IP_ASSET_FORM_LABELS } from '../../lib/ip-studio/asset-forms'
import { getStyleRights, IP_STYLES } from '../../lib/ip-studio/styles'
import type { IpStyleId } from '../../lib/ip-studio/types'
import { Badge } from '../ui'
import { StageCard } from './IpShared'

export function IpStyleStage() {
  const project = useIpStudioSelector((state) =>
    state.projects.find((item) => item.id === state.activeProjectId),
  )
  if (!project) return null
  const selected = project.brief.style.id

  return (
    <div className="space-y-3">
      <StageCard
        title="先选一个主风格"
        description="第一版只使用一个主风格。已确认的人物锁优先于风格默认值：风格只定义怎么画，不定义画谁。"
        actions={
          <Badge tone="warn">
            <ShieldAlert className="mr-1 inline h-3 w-3" />
            内置参考图未清权，仅用文字规范
          </Badge>
        }
      >
        <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
          {IP_STYLES.map((style) => {
            const active = selected === style.id
            const rights = getStyleRights(style.id)
            return (
              <button
                key={style.id}
                type="button"
                onClick={() => void ipStudioStore.selectStyle(style.id)}
                className={`rounded-xl border p-3 text-left transition-colors cursor-pointer ${
                  active ? 'border-accent bg-accent-soft/40' : 'border-line bg-panel hover:border-accent/50'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-[11px] font-mono text-ink-3">{style.id}</div>
                    <div className="text-sm font-semibold text-ink">{style.displayName}</div>
                  </div>
                  {active && <Check className="h-4 w-4 text-accent" />}
                </div>
                <p className="mt-1.5 text-[11px] leading-relaxed text-ink-2">{style.visualSummary}</p>
                <div className="mt-2 flex flex-wrap gap-1">
                  {style.capabilities.supportedForms.map((form) => (
                    <Badge key={form} tone="success">
                      {IP_ASSET_FORM_LABELS[form]}
                    </Badge>
                  ))}
                  {style.capabilities.conditionalForms.map((form) => (
                    <Badge key={form} tone="warn">
                      {IP_ASSET_FORM_LABELS[form]}（条件）
                    </Badge>
                  ))}
                  {style.capabilities.unsupportedForms.slice(0, 3).map((form) => (
                    <Badge key={form} tone="muted">
                      {IP_ASSET_FORM_LABELS[form]}（不支持）
                    </Badge>
                  ))}
                </div>
                <div className="mt-2 text-[10px] leading-relaxed text-ink-3">
                  参考素材：{rights.status === 'cleared' ? '已清权' : '未清权，text_spec_only'}
                </div>
              </button>
            )
          })}
        </div>
      </StageCard>

      <StyleDetail styleId={selected === 'legacy' ? 'IP-01' : selected} />
    </div>
  )
}

function StyleDetail({ styleId }: { styleId: IpStyleId }) {
  const style = IP_STYLES.find((item) => item.id === styleId)!
  return (
    <StageCard title={`${style.id} · ${style.displayName} 规则`} description="这些规则会逐条进入五段式 Prompt，并作为风格 QA 清单。">
      <div className="grid gap-3 md:grid-cols-3">
        <RuleList title="渲染规则" items={style.renderRules} />
        <RuleList title="负面规则" items={style.negativeRules} tone="danger" />
        <RuleList title="风格 QA" items={style.qa} tone="success" />
      </div>
    </StageCard>
  )
}

function RuleList({ title, items, tone = 'muted' }: { title: string; items: string[]; tone?: 'muted' | 'danger' | 'success' }) {
  return (
    <div className="rounded-lg bg-subtle/30 p-2.5">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-medium text-ink">{title}</span>
        <Badge tone={tone}>{items.length}</Badge>
      </div>
      <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[11px] leading-relaxed text-ink-2">
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </div>
  )
}
