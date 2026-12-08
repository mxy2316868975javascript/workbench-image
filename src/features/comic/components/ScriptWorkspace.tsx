import { useCallback, useState } from 'react'
import { Badge, Button, Textarea } from '@/components/ui'
import {
  type ComicPageDraft,
  type ComicScript,
  type ContentBrief,
  createComicId,
  MAX_SCRIPT_SOURCE,
  type PagePlanItem,
  type ReviewableStep,
  SCRIPT_STAGES,
  type ScriptStage,
  type StoryBeat,
  type StoryboardPage,
} from '@/lib/comic'
import {
  alignStoryboard,
  canApplyScript,
  canConfirmScriptStep,
  canGenerateScriptStep,
  emptyStoryboardPage,
  hasScriptContent,
  isScriptStepComplete,
} from '@/lib/comicScriptState'
import { BeatsEditor } from './BeatsEditor'
import { BriefEditor } from './BriefEditor'
import { PagePlanEditor } from './PagePlanEditor'
import { ScriptStep, type ScriptStepStatus, STEP_STATUS } from './ScriptStep'
import { StoryboardApplyDialog } from './StoryboardApplyDialog'
import { StoryboardEditor } from './StoryboardEditor'

interface ScriptWorkspaceProps {
  script: ComicScript
  pages: ComicPageDraft[]
  textConfigured: boolean
  busyStep: ReviewableStep | null
  errors: Partial<Record<ReviewableStep, string>>
  onSourceChange: (source: string) => void
  onBriefChange: (brief: ContentBrief) => void
  onBeatsChange: (beats: StoryBeat[]) => void
  onPagePlanChange: (pages: PagePlanItem[]) => void
  onStoryboardChange: (storyboard: StoryboardPage[]) => void
  onConfirmStep: (step: ReviewableStep) => void
  onGenerate: (step: ReviewableStep) => void
  onStop: () => void
  onApply: () => void
}

const titles: Record<ScriptStage, string> = {
  source: '原始文案',
  brief: '内容简报',
  beats: '情绪曲线',
  pagePlan: '页面规划',
  storyboard: '两格分镜',
}
const descriptions: Record<ReviewableStep, string> = {
  brief: '填写核心观点、目标读者、主要情绪和行动建议。关键词选填。',
  beats: '为每个转折写下内容和情绪。',
  pagePlan: '写下每页的主题和目标；如果已有转折，为每页至少关联一个。',
  storyboard: '每页上下两格。每格填写一个短标题和一段画面描述。',
}

export function ScriptWorkspace({
  script,
  pages,
  textConfigured,
  busyStep,
  errors,
  onSourceChange,
  onBriefChange,
  onBeatsChange,
  onPagePlanChange,
  onStoryboardChange,
  onConfirmStep,
  onGenerate,
  onStop,
  onApply,
}: ScriptWorkspaceProps) {
  const [preview, setPreview] = useState(false)
  const closePreview = useCallback(() => setPreview(false), [])
  const busy = busyStep !== null
  const status = (step: ScriptStage): ScriptStepStatus => {
    if (busyStep === step) return 'running'
    if (step !== 'source' && script.stale?.[step]) return 'review'
    if (isScriptStepComplete(script, step)) return 'done'
    return hasScriptContent(script, step) ? 'editing' : 'idle'
  }
  const ready = canApplyScript(script) && !busy
  const next = busyStep ?? (ready ? undefined : SCRIPT_STAGES.find((step) => status(step) !== 'done'))
  const startManual = (step: ReviewableStep) => {
    switch (step) {
      case 'brief':
        return onBriefChange({ claim: '', audience: '', emotion: '', action: '', keywords: [] })
      case 'beats':
        return onBeatsChange([{ id: createComicId('beat'), purpose: 'hook', summary: '', emotion: '' }])
      case 'pagePlan':
        return onPagePlanChange([{ id: createComicId('page'), beatIds: [], title: '', goal: '' }])
      case 'storyboard':
        return onStoryboardChange(
          script.pagePlan.length ? alignStoryboard(script.pagePlan, []) : [emptyStoryboardPage(createComicId('page'))],
        )
    }
  }
  return (
    <div className="grid items-start gap-6 lg:grid-cols-[200px_minmax(0,1fr)]">
      <aside className="rounded-2xl border border-line bg-panel p-4 lg:sticky lg:top-6">
        <p className="text-xs font-semibold text-ink">拆解进度</p>
        <ol className="mt-3 space-y-2 text-xs">
          {SCRIPT_STAGES.map((stage, index) => (
            <li key={stage} className="flex items-center justify-between gap-2">
              <span>
                {index}. {titles[stage]}
              </span>
              <Badge tone={STEP_STATUS[status(stage)].tone}>{STEP_STATUS[status(stage)].label}</Badge>
            </li>
          ))}
        </ol>
      </aside>
      <div className="flex min-w-0 flex-col gap-4">
        {!textConfigured && (
          <p className="rounded-xl border border-line bg-panel px-4 py-3 text-xs text-ink-2">
            未配置文本模型。每一步都可以手动填写，不会发起生成请求。
          </p>
        )}
        <section className="rounded-2xl border border-line bg-panel p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label htmlFor="comic-source" className="text-sm font-semibold text-ink">
              0. 原始文案
            </label>
            <Badge tone={script.source.length === MAX_SCRIPT_SOURCE ? 'warn' : 'muted'}>
              {script.source.length} / {MAX_SCRIPT_SOURCE} 字
            </Badge>
          </div>
          <Textarea
            id="comic-source"
            aria-label="原始长文"
            maxLength={MAX_SCRIPT_SOURCE}
            disabled={busy}
            className="mt-3 min-h-40 text-[13px] leading-6"
            value={script.source}
            onChange={(event) => onSourceChange(event.target.value)}
            placeholder="把小红书文案、口播稿或文章正文贴在这里…"
          />
          {script.source.length === MAX_SCRIPT_SOURCE && (
            <p className="mt-2 text-xs text-ink-2">已达原文上限，仅保留前 {MAX_SCRIPT_SOURCE} 字。</p>
          )}
          {busy && (
            <Button className="mt-2 min-h-11" onClick={onStop}>
              停止生成
            </Button>
          )}
        </section>
        {SCRIPT_STAGES.map((step, index) => {
          if (step === 'source') return null
          const reason = script.stale?.[step]
          const earlierStale = SCRIPT_STAGES.slice(0, index).find(
            (stage) => stage !== 'source' && script.stale?.[stage],
          )
          const guidance = earlierStale
            ? `请先复核「${titles[earlierStale]}」。`
            : isScriptStepComplete(script, step)
              ? '核对后可保留现稿。'
              : '请先补全本步内容。'
          return (
            <ScriptStep
              key={step}
              index={index}
              title={titles[step]}
              description={descriptions[step]}
              status={status(step)}
              isNext={step === next}
              error={errors[step]}
              reviewMessage={reason && `「${titles[reason]}」已改，此处仍是上一版。${guidance}`}
              hasData={hasScriptContent(script, step)}
              canConfirm={canConfirmScriptStep(script, step)}
              canGenerate={canGenerateScriptStep(script, step)}
              configured={textConfigured}
              busy={busy}
              onManual={() => startManual(step)}
              onConfirm={() => onConfirmStep(step)}
              onGenerate={() => onGenerate(step)}
            >
              {step === 'brief' && script.brief && <BriefEditor brief={script.brief} onChange={onBriefChange} />}
              {step === 'beats' && <BeatsEditor beats={script.beats} onChange={onBeatsChange} />}
              {step === 'pagePlan' && (
                <PagePlanEditor pages={script.pagePlan} beats={script.beats} onChange={onPagePlanChange} />
              )}
              {step === 'storyboard' && (
                <StoryboardEditor
                  storyboard={script.storyboard}
                  pagePlan={script.pagePlan}
                  onChange={onStoryboardChange}
                />
              )}
            </ScriptStep>
          )
        })}
        {script.storyboard.length > 0 && (
          <section className="rounded-2xl border border-line bg-panel p-5">
            <p className="mb-3 text-xs text-ink-2">
              {ready
                ? `${script.storyboard.length} 页分镜已就绪。先看与现有画布的差异，再决定是否应用。`
                : '分镜填完并复核后才能应用；查看画布不会覆盖内容。'}
            </p>
            <Button
              className="min-h-11"
              variant={ready ? 'primary' : 'secondary'}
              disabled={!ready}
              onClick={() => setPreview(true)}
            >
              应用分镜到画布
            </Button>
          </section>
        )}
      </div>
      <StoryboardApplyDialog
        open={preview}
        pages={pages}
        storyboard={script.storyboard}
        onClose={closePreview}
        onConfirm={() => {
          closePreview()
          onApply()
        }}
      />
    </div>
  )
}
