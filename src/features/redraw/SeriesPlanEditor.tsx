import { RefreshCw } from 'lucide-react'
import { Badge, Button, Textarea } from '@/components/ui'
import {
  isLegacySeriesCard,
  isLegacySeriesPlan,
  type RedrawSeriesCardPlan,
  type RedrawSeriesPlan,
} from '@/lib/redraw/series-plan'

export interface SeriesPlanEditorProps {
  plan: RedrawSeriesPlan
  companionAllowed: boolean
  busy: boolean
  onRegenerate: () => void
  onChange: (index: number, patch: Partial<RedrawSeriesCardPlan>) => void
}

const CONTRAST_AXES = ['近-远', '暗-明', '静-动', '冷-暖']

function legacyCardText(card: RedrawSeriesCardPlan): string {
  return [
    card.scene ? `场景：${card.scene}` : '',
    card.landmark ? `地标：${card.landmark}` : '',
    card.foreground ? `前景：${card.foreground}` : '',
    card.lighting ? `光影：${card.lighting}` : '',
    card.shot ? `景别：${card.shot}` : '',
    card.emotionBeat ? `情绪：${card.emotionBeat}` : '',
    card.storyAction ? `叙事：${card.storyAction}` : '',
    card.characterChange ? `人物变化：${card.characterChange}` : '',
    card.stagingHint ? `补充造型：${card.stagingHint}` : '',
  ]
    .filter(Boolean)
    .join('；')
}

/** 系列视觉规划编辑区：整组设定 + 每卡上下格节拍表，旧版规划字段只读展示。 */
export function SeriesPlanEditor({ plan, companionAllowed, busy, onRegenerate, onChange }: SeriesPlanEditorProps) {
  const legacy = isLegacySeriesPlan(plan)
  return (
    <details className="rdx-details" open={legacy}>
      <summary>
        系列视觉规划（{plan.cards.length} 张 · {plan.model}）
        {legacy ? <Badge tone="warn">旧版规划，建议重新规划</Badge> : null}
      </summary>
      <div className="rdx-source-summary">
        <p className="rdx-hint">
          <b>整组概念：</b>
          {plan.visualConcept}
        </p>
        <p className="rdx-hint">
          <b>整组色调：</b>
          {plan.palette}
        </p>
        {plan.recurringMotifs.length > 0 ? (
          <p className="rdx-hint">
            <b>主题元素：</b>
            {plan.recurringMotifs.join('、')}
          </p>
        ) : null}
        <div className="rdx-series-table-wrap">
          <table className="rdx-table rdx-series-table">
            <thead>
              <tr>
                <th>卡</th>
                <th>上格节拍</th>
                <th>下格节拍</th>
                <th>对比轴</th>
                <th>道具母题</th>
                <th>配角</th>
              </tr>
            </thead>
            <tbody>
              {plan.cards.map((card) => (
                <tr key={card.index}>
                  <td>#{card.index + 1}</td>
                  <td>{card.beatTop || '—'}</td>
                  <td>{card.beatBottom || '—'}</td>
                  <td>{card.contrastAxis || '—'}</td>
                  <td>{card.propMotif || '—'}</td>
                  <td>{card.companion || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="rdx-series-cards">
          {plan.cards.map((card) => (
            <details key={card.index} className="rdx-details">
              <summary>
                #{card.index + 1} {card.beatTop || '未写节拍'} · {card.beatBottom || '未写节拍'}
                {isLegacySeriesCard(card) ? <Badge tone="warn">旧版字段</Badge> : null}
              </summary>
              <div className="rdx-series-edit-grid">
                <div className="rdx-mini-field">
                  <span>上格节拍</span>
                  <Textarea
                    rows={2}
                    value={card.beatTop}
                    onChange={(event) => onChange(card.index, { beatTop: event.target.value })}
                    placeholder="建立：交代场景与角色处境"
                  />
                </div>
                <div className="rdx-mini-field">
                  <span>下格节拍</span>
                  <Textarea
                    rows={2}
                    value={card.beatBottom}
                    onChange={(event) => onChange(card.index, { beatBottom: event.target.value })}
                    placeholder="揭晓：角色做出意外选择"
                  />
                </div>
                <div className="rdx-mini-field">
                  <span>对比轴</span>
                  <select
                    className="rdx-select"
                    value={CONTRAST_AXES.includes(card.contrastAxis) ? card.contrastAxis : ''}
                    onChange={(event) => onChange(card.index, { contrastAxis: event.target.value })}
                  >
                    {CONTRAST_AXES.includes(card.contrastAxis) ? null : <option value="">自定义</option>}
                    {CONTRAST_AXES.map((axis) => (
                      <option key={axis} value={axis}>
                        {axis}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="rdx-mini-field">
                  <span>道具母题（2–3 个与互动方向）</span>
                  <Textarea
                    rows={2}
                    value={card.propMotif}
                    onChange={(event) => onChange(card.index, { propMotif: event.target.value })}
                    placeholder="陶罐、干叶、木托盘：角色扶住陶罐并整理干叶"
                  />
                </div>
                <div className="rdx-mini-field">
                  <span>配角安排</span>
                  <Textarea
                    rows={2}
                    value={card.companion}
                    disabled={!companionAllowed}
                    onChange={(event) => onChange(card.index, { companion: event.target.value })}
                    placeholder={
                      companionAllowed ? '身份/职责/动作/互动，或无额外配角' : '当前角色不允许配角，必须写“无额外配角”'
                    }
                  />
                </div>
                {isLegacySeriesCard(card) ? (
                  <div className="rdx-mini-field rdx-mini-field-wide">
                    <span>旧版字段（只读，重新规划后替换）</span>
                    <p className="rdx-hint">{legacyCardText(card)}</p>
                  </div>
                ) : null}
              </div>
            </details>
          ))}
        </div>
        <div className="rdx-actions-row">
          <Button
            size="sm"
            variant="secondary"
            loading={busy}
            onClick={onRegenerate}
            leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
          >
            重新规划整组
          </Button>
        </div>
      </div>
    </details>
  )
}
