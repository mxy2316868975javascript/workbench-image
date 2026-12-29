import { type ReactNode, useState } from 'react'
import { Badge, Button, Textarea } from '@/components/ui'
import { cn } from '@/lib/cn'
import type { PanelBrief, PanelFieldIssue, PanelProp, PanelScore } from '@/lib/redraw/briefs'

export interface PanelBriefEditorProps {
  imageIndex: number
  panel: 'top' | 'bottom'
  copyValue: string
  brief: PanelBrief
  beat?: string
  score?: PanelScore
  issues: PanelFieldIssue[]
  legacy: boolean
  stale: boolean
  companionAllowed: boolean
  busyTarget: boolean
  onCopyChange: (value: string) => void
  onUpdate: (patch: Partial<PanelBrief>) => void
  onRegenerate: () => void
  onEnrich: () => void
  onPreview: () => void
}

function scoreTone(score: number): string {
  if (score >= 80) return 'rdx-score-high'
  if (score >= 65) return 'rdx-score-mid'
  return 'rdx-score-low'
}

function FieldShell({
  id,
  label,
  field,
  issues,
  children,
}: {
  id: string
  label: string
  field: string
  issues: PanelFieldIssue[]
  children: ReactNode
}) {
  const list = issues.filter((issue) => issue.field === field)
  return (
    <div id={id} className={cn('rdx-mini-field', list.length > 0 && 'rdx-mini-field-invalid')}>
      <span>{label}</span>
      {children}
      {list.map((issue) => (
        <em key={`${issue.code}-${issue.message}`} className="rdx-field-issue">
          {issue.message}
        </em>
      ))}
    </div>
  )
}

function BriefGroup({ title, defaultOpen, children }: { title: string; defaultOpen?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(Boolean(defaultOpen))
  return (
    <details className="rdx-brief-group" open={open} onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>{title}</summary>
      <div className="rdx-brief-grid">{children}</div>
    </details>
  )
}

/** 单格分镜编辑卡：核心字段分组、丰富度评分与缺项诊断、单格重生成/补全/预览。 */
export function PanelBriefEditor({
  imageIndex,
  panel,
  copyValue,
  brief,
  beat,
  score,
  issues,
  legacy,
  stale,
  companionAllowed,
  busyTarget,
  onCopyChange,
  onUpdate,
  onRegenerate,
  onEnrich,
  onPreview,
}: PanelBriefEditorProps) {
  const panelLabel = panel === 'top' ? '上格' : '下格'
  const prefix = `第 ${imageIndex + 1} 张${panelLabel}`
  const props = brief.props ?? []
  const backgrounds = [0, 1].map((index) => brief.backgroundDetails?.[index] ?? '')
  const descriptionLength = Array.from(brief.description ?? '').length
  const backgroundText = backgrounds.filter(Boolean).join('、')
  const derivedLayers = [
    brief.foreground ? `前景${brief.foreground}` : '',
    brief.scene ? `中景${brief.scene}` : '',
    backgroundText ? `背景${backgroundText}` : '',
  ]
    .filter(Boolean)
    .join('；')
  const editedCount = brief.editedFields?.length ?? 0

  const issuesFor = (field: string) => issues.filter((issue) => issue.field === field)

  function updateProp(index: number, patch: Partial<PanelProp>) {
    onUpdate({ props: props.map((prop, current) => (current === index ? { ...prop, ...patch } : prop)) })
  }

  function addProp() {
    if (props.length >= 3) return
    onUpdate({ props: [...props, { name: '', position: '', interaction: '', occlusion: '' }] })
  }

  function removeProp(index: number) {
    onUpdate({ props: props.filter((_, current) => current !== index) })
  }

  function updateBackground(index: number, value: string) {
    onUpdate({ backgroundDetails: [0, 1].map((current) => (current === index ? value : (backgrounds[current] ?? ''))) })
  }

  return (
    <div className={cn('rdx-panel-brief', legacy && 'rdx-panel-brief-legacy')}>
      <header className="rdx-panel-brief-head">
        <div className="rdx-panel-brief-title">
          <b>
            #{imageIndex + 1} {panelLabel}
          </b>
          {beat ? <Badge tone="muted">{beat}</Badge> : null}
          {score ? <span className={cn('rdx-score-chip', scoreTone(score.score))}>{score.score} 分</span> : null}
          {legacy ? <Badge tone="warn">旧版分镜</Badge> : null}
          {stale ? <Badge tone="warn">分镜可能过期</Badge> : null}
          {editedCount > 0 ? <Badge tone="info">已手改 {editedCount}</Badge> : null}
        </div>
        <div className="rdx-panel-brief-actions">
          <Button size="sm" variant="ghost" loading={busyTarget} onClick={onRegenerate}>
            重新生成此格
          </Button>
          <Button size="sm" variant="ghost" loading={busyTarget} onClick={onEnrich}>
            只补丰富度
          </Button>
          <Button size="sm" variant="ghost" onClick={onPreview}>
            预览提示词
          </Button>
        </div>
      </header>

      {score && score.score < 80 && score.deductions.length > 0 ? (
        <div className="rdx-panel-diagnostics" role="status">
          <b>丰富度 {score.score}/100</b>
          <ul>
            {score.deductions.slice(0, 6).map((deduction) => (
              <li key={deduction}>{deduction}</li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="rdx-mini-field">
        <span>{panelLabel}文案</span>
        <Textarea
          rows={2}
          aria-label={`第 ${imageIndex + 1} 张${panelLabel}文案`}
          value={copyValue}
          onChange={(event) => onCopyChange(event.target.value)}
          placeholder={`${panelLabel}标题`}
        />
      </div>

      <BriefGroup title="画面核心" defaultOpen>
        <FieldShell
          label={`画面简述（${descriptionLength}/120）`}
          field="description"
          id={`brief-${imageIndex}-${panel}-description`}
          issues={issues}
        >
          <Textarea
            rows={2}
            aria-label={`第 ${imageIndex + 1} 张${panelLabel}插画简述`}
            value={brief.description ?? ''}
            onChange={(event) => onUpdate({ description: event.target.value })}
            placeholder="角色动作 + 2–3 个道具 + 环境位置关系 + 状态细节"
          />
        </FieldShell>
        <FieldShell label="景别视角" field="shot" id={`brief-${imageIndex}-${panel}-shot`} issues={issues}>
          <Textarea
            rows={1}
            aria-label={`第 ${imageIndex + 1} 张${panelLabel}景别视角`}
            value={brief.shot ?? ''}
            onChange={(event) => onUpdate({ shot: event.target.value })}
            placeholder="七分身侧身，微俯视，朝右"
          />
        </FieldShell>
        <FieldShell
          label="构图骨架（主体位置/占比/焦点/桌面线）"
          field="composition"
          id={`brief-${imageIndex}-${panel}-composition`}
          issues={issues}
        >
          <Textarea
            rows={2}
            aria-label={`第 ${imageIndex + 1} 张${panelLabel}构图骨架`}
            value={brief.composition ?? ''}
            onChange={(event) => onUpdate({ composition: event.target.value })}
            placeholder="主体位于左 1/3，占插画区高度约 60%，焦点在右下桌面，桌面线位于 55% 高度"
          />
        </FieldShell>
        <FieldShell label="表情" field="expression" id={`brief-${imageIndex}-${panel}-expression`} issues={issues}>
          <Textarea
            rows={1}
            aria-label={`第 ${imageIndex + 1} 张${panelLabel}表情`}
            value={brief.expression ?? ''}
            onChange={(event) => onUpdate({ expression: event.target.value })}
            placeholder="眉头微皱、眼睛看向左下方、嘴角平直、头部微低"
          />
        </FieldShell>
        <FieldShell label="动作" field="action" id={`brief-${imageIndex}-${panel}-action`} issues={issues}>
          <Textarea
            rows={1}
            aria-label={`第 ${imageIndex + 1} 张${panelLabel}动作`}
            value={brief.action ?? ''}
            onChange={(event) => onUpdate({ action: event.target.value })}
            placeholder="侧身面向左侧木窗，上身前倾约 30°"
          />
        </FieldShell>
        <FieldShell label="手势" field="gesture" id={`brief-${imageIndex}-${panel}-gesture`} issues={issues}>
          <Textarea
            rows={1}
            aria-label={`第 ${imageIndex + 1} 张${panelLabel}手势`}
            value={brief.gesture ?? ''}
            onChange={(event) => onUpdate({ gesture: event.target.value })}
            placeholder="靠近木窗一侧的前肢抬起并指向陶罐"
          />
        </FieldShell>
      </BriefGroup>

      <BriefGroup title={`画面元素（${props.length} 个道具）`} defaultOpen={!score || score.score < 80}>
        <div
          id={`brief-${imageIndex}-${panel}-props`}
          className={cn(
            'rdx-mini-field rdx-mini-field-wide',
            issuesFor('props').length > 0 && 'rdx-mini-field-invalid',
          )}
        >
          <span>语义道具（2–3 个，每个写清名称/方位/互动/遮挡）</span>
          <div className="rdx-prop-rows">
            {props.map((prop, index) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: 道具最多 3 项且按编辑顺序稳定渲染
              <div className="rdx-prop-row" key={`${panel}-${index}`}>
                <input
                  className="rdx-perf-input"
                  aria-label={`${prefix}道具 ${index + 1} 名称`}
                  value={prop.name}
                  onChange={(event) => updateProp(index, { name: event.target.value })}
                  placeholder="道具名"
                />
                <input
                  className="rdx-perf-input"
                  aria-label={`${prefix}道具 ${index + 1} 位置`}
                  value={prop.position}
                  onChange={(event) => updateProp(index, { position: event.target.value })}
                  placeholder="方位+位置"
                />
                <input
                  className="rdx-perf-input"
                  aria-label={`${prefix}道具 ${index + 1} 互动`}
                  value={prop.interaction}
                  onChange={(event) => updateProp(index, { interaction: event.target.value })}
                  placeholder="与角色的互动"
                />
                <input
                  className="rdx-perf-input"
                  aria-label={`${prefix}道具 ${index + 1} 遮挡`}
                  value={prop.occlusion}
                  onChange={(event) => updateProp(index, { occlusion: event.target.value })}
                  placeholder="遮挡关系/无遮挡"
                />
                <button
                  type="button"
                  className="rdx-icon-btn"
                  aria-label={`${prefix}删除道具 ${index + 1}`}
                  onClick={() => removeProp(index)}
                >
                  ×
                </button>
              </div>
            ))}
            {props.length < 3 ? (
              <Button size="sm" variant="ghost" onClick={addProp}>
                + 添加道具
              </Button>
            ) : null}
          </div>
          {issuesFor('props').map((issue) => (
            <em key={`${issue.code}-${issue.message}`} className="rdx-field-issue">
              {issue.message}
            </em>
          ))}
        </div>
        <FieldShell label="场景与环境" field="scene" id={`brief-${imageIndex}-${panel}-scene`} issues={issues}>
          <Textarea
            rows={2}
            aria-label={`第 ${imageIndex + 1} 张${panelLabel}场景与环境`}
            value={brief.scene ?? ''}
            onChange={(event) => onUpdate({ scene: event.target.value })}
            placeholder="旧木窗边的小书桌，桌面向右后方延伸，背景可见木门"
          />
        </FieldShell>
        <FieldShell
          label="场景地标（物件 + 方位 + 相对大小）"
          field="landmark"
          id={`brief-${imageIndex}-${panel}-landmark`}
          issues={issues}
        >
          <Textarea
            rows={1}
            aria-label={`第 ${imageIndex + 1} 张${panelLabel}场景地标`}
            value={brief.landmark ?? ''}
            onChange={(event) => onUpdate({ landmark: event.target.value })}
            placeholder="桌面右侧黄铜台灯，高约角色 1/3"
          />
        </FieldShell>
        <FieldShell
          label="前景遮挡（方位 + 遮挡/虚化）"
          field="foreground"
          id={`brief-${imageIndex}-${panel}-foreground`}
          issues={issues}
        >
          <Textarea
            rows={1}
            aria-label={`第 ${imageIndex + 1} 张${panelLabel}前景遮挡`}
            value={brief.foreground ?? ''}
            onChange={(event) => onUpdate({ foreground: event.target.value })}
            placeholder="左下角桌沿与卷起纸页虚化遮挡，占前景高度 15%"
          />
        </FieldShell>
        <FieldShell
          label="背景陈设（恰好 2 个）"
          field="backgroundDetails"
          id={`brief-${imageIndex}-${panel}-backgroundDetails`}
          issues={issues}
        >
          <div className="rdx-background-row">
            <input
              className="rdx-perf-input"
              aria-label={`${prefix}背景陈设 1`}
              value={backgrounds[0] ?? ''}
              onChange={(event) => updateBackground(0, event.target.value)}
              placeholder="背景陈设 1（如墙面旧地图）"
            />
            <input
              className="rdx-perf-input"
              aria-label={`${prefix}背景陈设 2`}
              value={backgrounds[1] ?? ''}
              onChange={(event) => updateBackground(1, event.target.value)}
              placeholder="背景陈设 2（如窗台薄荷）"
            />
          </div>
        </FieldShell>
      </BriefGroup>

      <BriefGroup title="光影与色彩">
        <FieldShell
          label="光影与氛围（主光方向 + 冷暖 + 投影）"
          field="lighting"
          id={`brief-${imageIndex}-${panel}-lighting`}
          issues={issues}
        >
          <Textarea
            rows={1}
            aria-label={`第 ${imageIndex + 1} 张${panelLabel}光影与氛围`}
            value={brief.lighting ?? ''}
            onChange={(event) => onUpdate({ lighting: event.target.value })}
            placeholder="左侧窗暖黄侧光，投影朝右下，背景冷灰蓝"
          />
        </FieldShell>
        <FieldShell
          label="本格色彩（主色 + 点缀色，继承整组色调）"
          field="palette"
          id={`brief-${imageIndex}-${panel}-palette`}
          issues={issues}
        >
          <Textarea
            rows={1}
            aria-label={`第 ${imageIndex + 1} 张${panelLabel}色彩`}
            value={brief.palette ?? ''}
            onChange={(event) => onUpdate({ palette: event.target.value })}
            placeholder="主色暖赭与米黄，点缀鼠尾草绿"
          />
        </FieldShell>
        <div className="rdx-mini-field rdx-mini-field-wide">
          <span>画面层次（自动派生，只读）</span>
          <p className="rdx-hint">{derivedLayers || '填写前景/场景/背景陈设后自动生成'}</p>
        </div>
      </BriefGroup>

      <BriefGroup title="连续性与表演">
        <FieldShell
          label="情绪节拍与视线目标"
          field="emotionBeat"
          id={`brief-${imageIndex}-${panel}-emotionBeat`}
          issues={issues}
        >
          <Textarea
            rows={2}
            aria-label={`第 ${imageIndex + 1} 张${panelLabel}情绪节拍`}
            value={brief.emotionBeat ?? ''}
            onChange={(event) => onUpdate({ emotionBeat: event.target.value })}
            placeholder="发现线索的专注：眉头微收、盯住书页、头部前倾"
          />
        </FieldShell>
        <FieldShell
          label="叙事动作（可见动作目标）"
          field="storyAction"
          id={`brief-${imageIndex}-${panel}-storyAction`}
          issues={issues}
        >
          <Textarea
            rows={1}
            aria-label={`第 ${imageIndex + 1} 张${panelLabel}叙事动作`}
            value={brief.storyAction ?? ''}
            onChange={(event) => onUpdate({ storyAction: event.target.value })}
            placeholder="右手扶杯、左手按住纸页，视线沿纸页移动"
          />
        </FieldShell>
        <FieldShell
          label="人物变化（至少 2 处）"
          field="characterChange"
          id={`brief-${imageIndex}-${panel}-characterChange`}
          issues={issues}
        >
          <Textarea
            rows={2}
            aria-label={`第 ${imageIndex + 1} 张${panelLabel}人物变化`}
            value={brief.characterChange ?? ''}
            onChange={(event) => onUpdate({ characterChange: event.target.value })}
            placeholder="系小方巾、围裙露纸条、身体前倾"
          />
        </FieldShell>
        <FieldShell label="造型与配饰" field="staging" id={`brief-${imageIndex}-${panel}-staging`} issues={issues}>
          <Textarea
            rows={2}
            aria-label={`第 ${imageIndex + 1} 张${panelLabel}造型与配饰`}
            value={brief.staging ?? ''}
            onChange={(event) => onUpdate({ staging: event.target.value })}
            placeholder="临时配饰 / 服装状态 / 材质细节；没有写无额外配饰"
          />
        </FieldShell>
        <FieldShell label="配角安排" field="companion" id={`brief-${imageIndex}-${panel}-companion`} issues={issues}>
          <Textarea
            rows={2}
            aria-label={`第 ${imageIndex + 1} 张${panelLabel}配角安排`}
            value={brief.companion ?? ''}
            disabled={!companionAllowed}
            onChange={(event) => onUpdate({ companion: event.target.value })}
            placeholder={
              companionAllowed ? '身份/职责/动作/互动，或无额外配角' : '当前角色不允许配角，请写“无额外配角”'
            }
          />
        </FieldShell>
      </BriefGroup>
    </div>
  )
}
