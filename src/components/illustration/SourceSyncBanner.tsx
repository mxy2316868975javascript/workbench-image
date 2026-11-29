/**
 * 配图项目顶部提示：反推侧文章是否已更新。
 * 只做提示和手动同步，不自动覆盖用户在配图工作区里的编辑。
 */
import { Button } from '../ui'
import { illustrationStore, useIllustrationStoreSelector } from '../../store/illustrationStore'
import { useReverseStoreSelector } from '../../store/reverseStore'
import { detectSourceDrift } from '../../lib/illustration/source-sync'

export function SourceSyncBanner() {
  const project = useIllustrationStoreSelector((state) =>
    state.activeProjectId ? state.projects[state.activeProjectId] : undefined,
  )
  const upstream = useReverseStoreSelector((state) => state.project)

  if (!project?.source?.planId) return null
  const drift = detectSourceDrift(project, upstream ?? undefined)
  if (drift.state === 'none') return null

  if (drift.state === 'missing') {
    return (
      <div className="mx-auto w-full max-w-5xl px-4 pt-3">
        <div className="rounded-xl border border-line bg-panel/60 px-3 py-2 text-[11px] leading-relaxed text-ink-3">
          上游反推项目已不存在（可能被清空或从备份恢复），当前配图内容不受影响。
        </div>
      </div>
    )
  }

  return (
    <div className="mx-auto w-full max-w-5xl px-4 pt-3">
      <div className="flex flex-wrap items-start justify-between gap-2 rounded-xl border border-accent/40 bg-accent-soft/40 px-3 py-2">
        <div className="min-w-0 text-[11px] leading-relaxed text-ink-2">
          <span className="font-medium text-ink">反推侧文章已更新</span>
          {drift.upstreamTitle ? <span>：{drift.upstreamTitle}</span> : null}
          <span className="text-ink-3">。同步后现有配图策略会标记为过期，需要重新生成。</span>
        </div>
        <Button
          size="xs"
          variant="primary"
          onClick={() => {
            if (upstream) illustrationStore.syncFromSource(project.id, upstream)
          }}
        >
          同步最新文章
        </Button>
      </div>
    </div>
  )
}
