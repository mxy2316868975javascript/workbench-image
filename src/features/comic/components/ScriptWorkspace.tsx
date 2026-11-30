import { LayoutTemplate, Square } from 'lucide-react'
import { Badge, Button, EmptyState, Textarea } from '@/components/ui'
import {
  type ComicScript,
  type ContentBrief,
  MAX_SCRIPT_SOURCE,
  type PagePlanItem,
  type StoryBeat,
  type StoryboardPage,
} from '@/lib/comic'
import type { ScriptStepKey } from '../script'
import { BeatsEditor } from './BeatsEditor'
import { BriefEditor } from './BriefEditor'
import { PagePlanEditor } from './PagePlanEditor'
import { ScriptStep, type ScriptStepStatus } from './ScriptStep'
import { StoryboardEditor } from './StoryboardEditor'

interface ScriptWorkspaceProps {
  script: ComicScript
  textConfigured: boolean
  busyStep: ScriptStepKey | null
  errors: Partial<Record<ScriptStepKey, string>>
  onSourceChange: (source: string) => void
  onBriefChange: (brief: ContentBrief) => void
  onBeatsChange: (beats: StoryBeat[]) => void
  onPagePlanChange: (pages: PagePlanItem[]) => void
  onStoryboardChange: (storyboard: StoryboardPage[]) => void
  onGenerate: (step: ScriptStepKey) => void
  onStop: () => void
  onApply: () => void
}

function statusOf(
  step: ScriptStepKey,
  busyStep: ScriptStepKey | null,
  error: string | undefined,
  hasData: boolean,
): ScriptStepStatus {
  if (busyStep === step) return 'running'
  if (error) return 'error'
  return hasData ? 'done' : 'idle'
}

export function ScriptWorkspace({
  script,
  textConfigured,
  busyStep,
  errors,
  onSourceChange,
  onBriefChange,
  onBeatsChange,
  onPagePlanChange,
  onStoryboardChange,
  onGenerate,
  onStop,
  onApply,
}: ScriptWorkspaceProps) {
  const sourceReady = script.source.trim().length > 0 && script.source.length <= MAX_SCRIPT_SOURCE
  const isBusy = busyStep !== null
  const blockedForStep = (step: ScriptStepKey) => isBusy && busyStep !== step

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-4">
      {!textConfigured ? (
        <p className="rounded-lg border border-line bg-warn-soft px-3 py-2 text-[11px] leading-5 text-warn">
          文本端点未配置：在 .env 设置 VITE_TEXT_BASE_URL 和 VITE_TEXT_MODEL
          后，生成按钮才可用；也可以手动填写每个步骤。
        </p>
      ) : null}

      <section className="rounded-xl border border-line bg-panel p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold text-ink">0. 长文</h2>
              <Badge>{script.source.length} 字</Badge>
            </div>
            <p className="text-[11px] leading-5 text-ink-3">粘贴原始文案。长文只用于拆解，不会直接发给图片模型。</p>
          </div>
          {busyStep ? (
            <Button size="sm" variant="secondary" onClick={onStop} leftIcon={<Square className="h-3.5 w-3.5" />}>
              停止生成
            </Button>
          ) : null}
        </div>

        <Textarea
          className="mt-3 min-h-40 text-xs leading-6"
          value={script.source}
          onChange={(event) => onSourceChange(event.target.value)}
          placeholder="把小红书文案、口播稿或文章正文贴在这里…"
          aria-label="原始长文"
        />

        {script.source.length > MAX_SCRIPT_SOURCE ? (
          <p className="mt-2 text-[11px] text-danger">超过 {MAX_SCRIPT_SOURCE} 字，请先精简再生成。</p>
        ) : null}

        <p className="mt-2 text-[11px] text-ink-3">
          建议流程：先看简报和情绪曲线，确认方向后再生成页面和分镜；上游改了，下游要重新生成。
        </p>
      </section>

      <ScriptStep
        index={1}
        title="内容简报"
        description="把长文压成一句话观点、目标读者、主要情绪和行动建议。"
        status={statusOf('brief', busyStep, errors.brief, script.brief !== null)}
        error={errors.brief ?? null}
        hasData={script.brief !== null}
        canGenerate={sourceReady && textConfigured && !blockedForStep('brief')}
        disabled={blockedForStep('brief')}
        onGenerate={() => onGenerate('brief')}
      >
        {script.brief ? <BriefEditor brief={script.brief} onChange={onBriefChange} /> : null}
      </ScriptStep>

      <ScriptStep
        index={2}
        title="情绪曲线"
        description="拆成 5-8 个转折：钩子、重构、例子、方法、边界、收尾。"
        status={statusOf('beats', busyStep, errors.beats, script.beats.length > 0)}
        error={errors.beats ?? null}
        hasData={script.beats.length > 0}
        canGenerate={Boolean(script.brief) && sourceReady && textConfigured && !blockedForStep('beats')}
        disabled={blockedForStep('beats')}
        onGenerate={() => onGenerate('beats')}
      >
        <BeatsEditor beats={script.beats} onChange={onBeatsChange} />
      </ScriptStep>

      <ScriptStep
        index={3}
        title="页面规划"
        description="决定做几页：每页一个目标，并关联对应的情绪转折。"
        status={statusOf('pagePlan', busyStep, errors.pagePlan, script.pagePlan.length > 0)}
        error={errors.pagePlan ?? null}
        hasData={script.pagePlan.length > 0}
        canGenerate={script.beats.length > 0 && textConfigured && !blockedForStep('pagePlan')}
        disabled={blockedForStep('pagePlan')}
        onGenerate={() => onGenerate('pagePlan')}
      >
        <PagePlanEditor pages={script.pagePlan} beats={script.beats} onChange={onPagePlanChange} />
      </ScriptStep>

      <ScriptStep
        index={4}
        title="分镜"
        description="每页固定 2 格：短标题 + 可画的画面描述；标题不发给图片模型。"
        status={statusOf('storyboard', busyStep, errors.storyboard, script.storyboard.length > 0)}
        error={errors.storyboard ?? null}
        hasData={script.storyboard.length > 0}
        canGenerate={script.pagePlan.length > 0 && textConfigured && !blockedForStep('storyboard')}
        disabled={blockedForStep('storyboard')}
        onGenerate={() => onGenerate('storyboard')}
      >
        <StoryboardEditor storyboard={script.storyboard} pagePlan={script.pagePlan} onChange={onStoryboardChange} />
      </ScriptStep>

      {script.storyboard.length === 0 ? (
        <EmptyState title="还没有分镜" description="至少完成第 4 步，才能把页面结构和标题带进画布。" />
      ) : (
        <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-panel px-4 py-3">
          <div className="space-y-0.5">
            <p className="text-xs font-medium text-ink">应用到画布</p>
            <p className="text-[11px] text-ink-3">
              分镜共 {script.storyboard.length} 页；应用后可在画面页逐页生成，已选的图会按页保留。
            </p>
          </div>
          <Button
            variant="primary"
            onClick={onApply}
            disabled={script.storyboard.length === 0 || isBusy}
            leftIcon={<LayoutTemplate className="h-4 w-4" />}
          >
            应用到画布
          </Button>
        </section>
      )}
    </div>
  )
}
