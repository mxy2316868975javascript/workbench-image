import { AlertTriangle, Check, Eye, Play, RefreshCw, Sparkles, Square, Type } from 'lucide-react'
import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { useImageViewer } from '@/components/image-viewer'
import { Badge, Button, EmptyState, Field, Input, Spinner } from '@/components/ui'
import { Elapsed } from '@/components/workflow/Elapsed'
import { SubstepTimeline } from '@/components/workflow/SubstepTimeline'
import { WorkflowInspectorHeader } from '@/components/workflow/WorkflowInspectorHeader'
import { WorkflowInspectorSection } from '@/components/workflow/WorkflowInspectorSection'
import { formatDateTime } from '@/lib/date-time'
import { coverPlanOf, isDeliverySelected, planRoleLabel } from '@/lib/link/plan-layout'
import { isPlanComplete } from '@/lib/link/plan-state'
import { xhsContentCardMax } from '@/lib/link/publish-spec'
import { LINK_STYLE_PRESETS, stylePresetOf } from '@/lib/link/style-presets'
import type {
  GenerationConfig,
  LinkContentLayout,
  LinkCoverLayout,
  LinkCoverMode,
  LinkDeliveryConfig,
  LinkDraft,
  LinkHealth,
  RoleReplaceConfig,
} from '@/lib/link/types'
import { platformLabel } from '@/lib/link/types'
import { AnalysisPanels } from '../components/AnalysisPanels'
import { DetailSections } from '../components/DetailSections'
import { LinkImageGrid, type LinkImageItem } from '../components/LinkImageGrid'
import { LoginPanel } from '../components/LoginPanel'
import { SourceCard } from '../components/SourceCard'
import { useLinkWorkflow } from '../useLinkWorkflow'
import {
  buildAnalyzeDetails,
  buildBatchDetails,
  buildCleanDetails,
  buildContentDetails,
  buildCoverDetails,
  buildDeliveryDetails,
  buildLinkDetails,
  buildLoginDetails,
  buildPlanDetails,
  buildReviewDetails,
  buildSampleCheckDetails,
  buildVisionDetails,
} from './inspector-details'
import {
  batchReadiness,
  canGenerateSingleImage,
  canRegenerateSelection,
  deliveryExportState,
  hasSampleImage,
  hasStaleAnalysis,
  hasValidSampleConfirmation,
  isConfirmed,
  isCoverConfirmed,
  isRoleReplaceMode,
  LINK_STATUS_LABEL,
  type LinkNodeId,
  type LinkNodeView,
  type LinkRunMap,
  missingSourceImageIndexes,
  previewDisabledFor,
  selectedGenerationTargets,
} from './model'
import { RoleReplacePanel } from './RoleReplacePanel'

export interface LinkInspectorProps {
  draft: LinkDraft
  run: LinkRunMap
  nodes: LinkNodeView[]
  nodeId: LinkNodeId
  runningZh: boolean
  /** 任一阶段、抓取流水线或历史恢复中 */
  busy: boolean
  /** 流水线/样图阶段锁；单张图片生成不阻塞其他图片操作 */
  pipelineBusy: boolean
  error: string | null
  health: LinkHealth | null
  historyCount: number
  generationConfig: GenerationConfig
  onSetUrl: (value: string) => void
  onStart: () => void
  onRestart: () => void
  onUrlEnter: () => void
  onStop: () => void
  onStopImage: (index: number) => void
  onRetry: (id: LinkNodeId) => void
  onRetryImage: (index: number) => void
  onConfirm: () => void
  onRunCover: () => void
  onSelectCoverTitle: (index: number | null) => void
  onUpdateCoverLine: (index: number, text: string) => void
  onAddCoverLine: (role: 'series' | 'badge') => void
  onRemoveCoverLine: (index: number) => void
  onSetCoverIncludeIssue: (enabled: boolean) => void
  onResetCoverLines: () => void
  onRestoreOriginalCover: () => void
  onApplyCoverMode: (mode: LinkCoverMode) => void | Promise<void>
  onSetCoverLayout: (layout: LinkCoverLayout) => void
  onSetContentLayout: (layout: LinkContentLayout) => void
  onRebuildCardPlans: () => void | Promise<void>
  onSetDeliverySelected: (index: number, selected: boolean) => void
  onSetAllDeliverySelected: (selected: boolean) => void
  onRerollCoverCast: () => void
  onConfirmCover: () => void
  onGenerateSample: () => void
  onConfirmSample: () => void
  onContinueGeneration: () => void
  onRegenerateSelected: () => void
  onUpdateConfig: (patch: Partial<GenerationConfig>) => void
  onUpdateRoleReplace: (patch: Partial<RoleReplaceConfig>) => void
  onRunRoleReplace: () => void
  onUpdateDeliveryConfig: (patch: Partial<LinkDeliveryConfig>) => void
  onPreview: () => void
  onNew: () => void
}

export const LinkInspector = memo(function LinkInspector({
  draft,
  run,
  nodes,
  nodeId,
  runningZh,
  busy,
  pipelineBusy,
  error,
  health,
  historyCount,
  generationConfig,
  onSetUrl,
  onStart,
  onRestart,
  onUrlEnter,
  onStop,
  onStopImage,
  onRetry,
  onRetryImage,
  onConfirm,
  onRunCover,
  onSelectCoverTitle,
  onUpdateCoverLine,
  onAddCoverLine,
  onRemoveCoverLine,
  onSetCoverIncludeIssue,
  onResetCoverLines,
  onRestoreOriginalCover,
  onApplyCoverMode,
  onSetCoverLayout,
  onSetContentLayout,
  onRebuildCardPlans,
  onSetDeliverySelected,
  onSetAllDeliverySelected,
  onRerollCoverCast,
  onConfirmCover,
  onGenerateSample,
  onConfirmSample,
  onContinueGeneration,
  onRegenerateSelected,
  onUpdateConfig,
  onUpdateRoleReplace,
  onRunRoleReplace,
  onUpdateDeliveryConfig,
  onPreview,
  onNew,
}: LinkInspectorProps) {
  // 图片态从 store 直接订阅，partial 高频更新不再触发整页重渲。
  const images = useLinkWorkflow((state) => state.images)
  const generated = useLinkWorkflow((state) => state.generated)
  const generatedPartial = useLinkWorkflow((state) => state.generatedPartial)
  const hasImageCache = images.some(Boolean)
  const node = nodes.find((item) => item.id === nodeId) ?? nodes[0]
  const activeStyleId = stylePresetOf(generationConfig.styleNote)?.id ?? null
  const running = runningZh || busy
  const currentGenerated = generated
  const currentPartial = generatedPartial
  const sampleConfirmed = hasValidSampleConfirmation(draft)
  const hasSample = hasSampleImage(draft)
  const generateBlockedReason = busy
    ? '当前任务运行中，先停止或等待完成'
    : !draft.noteContent
      ? '先完成图片解析'
      : !isConfirmed(draft)
        ? '先确认文案'
        : !isCoverConfirmed(draft)
          ? '先确认封面'
          : null
  const generateDisabled = Boolean(generateBlockedReason)
  const deliveryState = deliveryExportState(draft)
  const batchReady = batchReadiness(draft)
  const hasExistingWork = Boolean(draft.source || draft.analysis || draft.noteContent || draft.imagePlan.length > 0)
  const [startArmed, setStartArmed] = useState(false)
  const [newArmed, setNewArmed] = useState(false)
  const startTimerRef = useRef<number | null>(null)
  const newTimerRef = useRef<number | null>(null)

  useEffect(() => {
    void nodeId
    void draft.id
    void draft.url
    if (startTimerRef.current !== null) {
      window.clearTimeout(startTimerRef.current)
      startTimerRef.current = null
    }
    if (newTimerRef.current !== null) {
      window.clearTimeout(newTimerRef.current)
      newTimerRef.current = null
    }
    setStartArmed(false)
    setNewArmed(false)
  }, [nodeId, draft.id, draft.url])

  useEffect(
    () => () => {
      if (startTimerRef.current !== null) window.clearTimeout(startTimerRef.current)
      if (newTimerRef.current !== null) window.clearTimeout(newTimerRef.current)
    },
    [],
  )

  const armStart = () => {
    if (busy || !draft.url) return
    if (!hasExistingWork) {
      onStart()
      return
    }
    if (startArmed) {
      if (startTimerRef.current !== null) {
        window.clearTimeout(startTimerRef.current)
        startTimerRef.current = null
      }
      setStartArmed(false)
      onRestart()
      return
    }
    setStartArmed(true)
    startTimerRef.current = window.setTimeout(() => {
      startTimerRef.current = null
      setStartArmed(false)
    }, 3000)
  }

  const armNew = () => {
    if (busy) return
    if (newArmed) {
      if (newTimerRef.current !== null) {
        window.clearTimeout(newTimerRef.current)
        newTimerRef.current = null
      }
      setNewArmed(false)
      onNew()
      return
    }
    setNewArmed(true)
    newTimerRef.current = window.setTimeout(() => {
      newTimerRef.current = null
      setNewArmed(false)
    }, 3000)
  }
  const viewer = useImageViewer()
  const sourceItems = useMemo<LinkImageItem[]>(
    () =>
      (draft.source?.imageUrls ?? [])
        .map((url, index): LinkImageItem | null => {
          const src = images[index] || url
          return src
            ? {
                id: `source-${index}`,
                src,
                label: `原图 ${index + 1}`,
                alt: `原图 ${index + 1}`,
                downloadName: `source-${index + 1}.png`,
              }
            : null
        })
        .filter((item): item is LinkImageItem => item !== null),
    [draft.source?.imageUrls, images],
  )
  const currentPlans = draft.imagePlan
  const samplePlan = coverPlanOf(currentPlans) ?? currentPlans[0]
  const sampleIndex = samplePlan?.index ?? 0
  const sampleSourceIndex = samplePlan?.sourceIndex ?? null
  const sampleImage = currentGenerated[sampleIndex] ?? currentPartial[sampleIndex]
  const sampleSourceItem = useMemo<LinkImageItem | null>(() => {
    if (sampleSourceIndex !== null) {
      const base = sourceItems.find((item) => item.id === `source-${sampleSourceIndex}`)
      if (base) {
        return {
          ...base,
          id: `sample-source-${sampleIndex}`,
          label: sampleSourceIndex === 0 && samplePlan?.role === 'cover' ? '原封面' : `原图 ${sampleSourceIndex + 1}`,
        }
      }
    }
    const url = samplePlan?.sourceUrl ?? ''
    if (samplePlan?.sourceIndex === null && url) {
      return {
        id: `sample-source-${sampleIndex}`,
        src: url.startsWith('data:') ? url : `/api/link/image?url=${encodeURIComponent(url)}`,
        label: '原封面',
        alt: '原封面',
        downloadName: `source-cover.png`,
      }
    }
    return null
  }, [sampleSourceIndex, sampleIndex, samplePlan?.role, samplePlan?.sourceIndex, samplePlan?.sourceUrl, sourceItems])
  const sampleItems = useMemo<LinkImageItem[]>(() => {
    const items: LinkImageItem[] = []
    if (sampleSourceItem) items.push(sampleSourceItem)
    if (sampleImage) {
      const sampleLabel = '样图'
      items.push({
        id: `sample-${sampleIndex}`,
        src: sampleImage,
        label: currentGenerated[sampleIndex] ? sampleLabel : `${sampleLabel}生成中`,
        alt: sampleLabel,
        downloadName: `sample-${sampleIndex + 1}.png`,
      })
    }
    return items
  }, [sampleSourceItem, currentGenerated, sampleImage, sampleIndex])
  const generatedItems = useMemo<LinkImageItem[]>(
    () =>
      currentPlans
        .map((plan): LinkImageItem | null => {
          const src = currentGenerated[plan.index] ?? currentPartial[plan.index]
          const roleLabel = planRoleLabel(plan)
          return src
            ? {
                id: `generated-${plan.index}`,
                src,
                label: currentGenerated[plan.index] ? roleLabel : `${roleLabel}生成中`,
                alt: roleLabel,
                downloadName: `generated-${plan.index + 1}.png`,
              }
            : null
        })
        .filter((item): item is LinkImageItem => item !== null),
    [currentPlans, currentGenerated, currentPartial],
  )
  if (!node) return null
  const stale = hasStaleAnalysis(draft)

  const renderBody = () => {
    if (isRoleReplaceMode(draft) && ['analyze', 'cover', 'sample', 'batch'].includes(node.id)) {
      return (
        <div className="space-y-4">
          <EmptyState
            title="当前为角色替换模式，此步骤已跳过"
            description="完成图片解析后，在「角色替换」节点生成替换图，再打开预览。"
          />
        </div>
      )
    }
    switch (node.id) {
      case 'link': {
        const sections = buildLinkDetails(draft, historyCount)
        return (
          <div className="space-y-4">
            <Field
              label="链接"
              htmlFor="link-url"
              hint="支持直接粘贴分享文案，会自动提取第一个链接。"
              error={error ?? undefined}
            >
              <Input
                id="link-url"
                value={draft.url}
                disabled={busy}
                onChange={(event) => onSetUrl(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key !== 'Enter' || busy) return
                  onUrlEnter()
                }}
                placeholder="https://xhslink.com/... 或 https://v.douyin.com/..."
              />
            </Field>
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={draft.platform === 'douyin' ? 'info' : draft.platform === 'xhs' ? 'accent' : 'muted'}>
                {platformLabel(draft.platform)}
              </Badge>
              {draft.platform ? <span className="text-[12px] text-ink-3">已识别平台</span> : null}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant={startArmed ? 'danger' : 'primary'}
                leftIcon={<Play className="h-3.5 w-3.5" />}
                loading={runningZh}
                disabled={busy || !draft.url}
                title={
                  hasExistingWork
                    ? startArmed
                      ? '再点一次确认清空当前结果并从头抓取'
                      : '清空当前解析、封面、样图和生成结果，从当前链接重新抓取并自动推进'
                    : undefined
                }
                onClick={armStart}
              >
                {hasExistingWork ? (startArmed ? '确认重新开始' : '重新开始') : '开始抓取'}
              </Button>
              {busy ? (
                <Button
                  size="sm"
                  variant="secondary"
                  leftIcon={<Square className="h-3.5 w-3.5" />}
                  onClick={() => onStop()}
                >
                  停止
                </Button>
              ) : null}
            </div>
            <p className="text-[11px] leading-5 text-ink-3">
              需要本地 pnpm dev / preview，并安装 ego-browser；静态部署没有抓取接口。
            </p>
            <DetailSections sections={sections} />
          </div>
        )
      }

      case 'login': {
        const sections = buildLoginDetails(draft, run, health)
        return (
          <div className="space-y-4">
            <LoginPanel
              platform={draft.platform}
              message={node.error ?? ''}
              running={busy}
              done={Boolean(draft.source)}
              onRetry={() => onRetry('login')}
              onStop={onStop}
            />
            <DetailSections sections={sections} />
          </div>
        )
      }

      case 'content': {
        const sections = buildContentDetails(draft)
        return draft.source ? (
          <div className="space-y-4">
            <SourceCard source={draft.source} />
            <Button
              size="sm"
              variant="secondary"
              leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
              disabled={busy}
              onClick={() => onRetry('content')}
            >
              重新抓取
            </Button>
            <DetailSections sections={sections} />
          </div>
        ) : (
          <EmptyState title="还没有内容" description="抓取完成后会显示标题、作者、互动和配图。" />
        )
      }

      case 'vision': {
        const sections = buildVisionDetails(draft)
        const missingImages = missingSourceImageIndexes(draft, images)
        return (
          <div className="space-y-4">
            {node.status === 'running' ? (
              <div className="flex items-center gap-2 text-[12px] text-ink-3">
                <Spinner className="h-3 w-3" />
                逐图识别 {node.progress ? `${node.progress.done}/${node.progress.total}` : '…'}
              </div>
            ) : null}
            {sourceItems.length > 0 ? (
              <LinkImageGrid
                items={sourceItems}
                onOpen={(index) => viewer.open(sourceItems, index, { allowDownload: true })}
              />
            ) : null}
            <Button
              size="sm"
              variant="secondary"
              leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
              disabled={running || !draft.source || images.filter(Boolean).length === 0 || missingImages.length > 0}
              title={
                missingImages.length > 0
                  ? `还有 ${missingImages.length} 张配图未下载，先点「继续生成」补全配图`
                  : undefined
              }
              onClick={() => onRetry('vision')}
            >
              {draft.noteContent ? '重新解析图片' : '解析图片'}
            </Button>
            {draft.noteContent ? (
              <DetailSections sections={sections} />
            ) : (
              <EmptyState title="还没有解析图片" description="抓取完成后会自动逐图识别文字和画面。" />
            )}
          </div>
        )
      }

      case 'clean': {
        const sections = buildCleanDetails(draft)
        return draft.source ? (
          <div className="space-y-4">
            <Button
              size="sm"
              variant="secondary"
              leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
              disabled={busy}
              onClick={() => onRetry('clean')}
            >
              重新清洗
            </Button>
            <DetailSections sections={sections} />
          </div>
        ) : (
          <EmptyState title="还没有作品信息" description="抓取完成后会自动整理配图和元数据。" />
        )
      }

      case 'replace':
        return (
          <RoleReplacePanel
            draft={draft}
            run={run}
            busy={busy}
            generated={generated}
            generatedPartial={generatedPartial}
            onUpdate={onUpdateRoleReplace}
            onRun={onRunRoleReplace}
          />
        )

      case 'analyze': {
        const sections = buildAnalyzeDetails(draft)
        return (
          <div className="space-y-4">
            {stale ? (
              <div className="flex items-start gap-1.5 rounded-lg border border-warn/30 bg-warn-soft/50 px-2.5 py-2 text-[12px] leading-5 text-warn">
                <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
                内容已更新，当前分析结果已过期，需要重新分析。
              </div>
            ) : null}
            {node.status === 'running' ? (
              <div className="flex items-center gap-2 text-[12px] text-ink-3">
                <Spinner className="h-3 w-3" />
                分析中… {node.progress ? `${node.progress.done}/${node.progress.total}` : ''}
              </div>
            ) : null}
            {draft.platform === 'xhs' && !hasImageCache ? (
              <p className="text-[11px] leading-5 text-ink-3">
                当前记录没有配图缓存；要拆解配图里的问答，回到链接节点重新抓取。
              </p>
            ) : null}
            {draft.analysis ? (
              <AnalysisPanels analysis={draft.analysis} />
            ) : (
              <EmptyState
                icon={<Sparkles className="h-6 w-6" />}
                title="还没有分析"
                description="抓取作品后会自动做规则分析；配置文本模型后会补上摘要和洞察。"
              />
            )}
            <Button
              size="sm"
              variant="secondary"
              leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
              disabled={running}
              onClick={() => onRetry('analyze')}
            >
              重新分析
            </Button>
            <DetailSections sections={sections} />
          </div>
        )
      }

      case 'cover': {
        const sections = buildCoverDetails(draft)
        const brief = draft.coverBrief
        const confirmed = isCoverConfirmed(draft)
        // 封面文字或标题改过但没重新点确认时，按钮必须可点，避免旧确认继续放行。
        const coverDirty = Boolean(brief) && draft.coverVersion !== draft.confirmedCoverVersion
        const detection = draft.coverDetection
        const mode = detection?.mode ?? 'extra-cover'
        const sourceImageCount = draft.source?.imageUrls.length ?? 0
        const externalCover = Boolean(draft.source?.coverUrl && !draft.source.imageUrls.includes(draft.source.coverUrl))
        const lineLabels: Record<string, string> = {
          title: '主标题',
          series: '系列',
          badge: '期数',
          other: '其他',
        }
        const showOriginalCover = mode === 'first-image-cover' || externalCover
        const visibleLines = (brief?.coverLines ?? [])
          .map((line, originalIndex) => ({ line, originalIndex }))
          .filter(({ line }) => brief?.includeIssue === true || line.role !== 'badge')
        const coverUrl = showOriginalCover ? (draft.source?.coverUrl ?? '') : ''
        // 原封面走本地代理，避免远程图防盗链；data URL 直接用。
        const coverSrc = coverUrl
          ? coverUrl.startsWith('data:')
            ? coverUrl
            : `/api/link/image?url=${encodeURIComponent(coverUrl)}`
          : mode === 'first-image-cover'
            ? (images[0] ?? '')
            : ''
        return (
          <div className="space-y-4">
            <div className="space-y-2 rounded-lg border border-line bg-subtle/25 px-2.5 py-2">
              <p className="text-[12px] font-medium text-ink">封面来源</p>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  disabled={busy || running}
                  onClick={() => onApplyCoverMode('first-image-cover')}
                  className={`rounded-lg border px-2 py-1 text-[12px] transition disabled:cursor-not-allowed disabled:opacity-50 ${
                    mode === 'first-image-cover'
                      ? 'border-accent/60 bg-accent-soft/40 text-ink'
                      : 'border-line bg-panel-soft text-ink-2 hover:border-accent/40'
                  }`}
                >
                  首图是独立封面
                </button>
                <button
                  type="button"
                  disabled={busy || running}
                  onClick={() => onApplyCoverMode('extra-cover')}
                  className={`rounded-lg border px-2 py-1 text-[12px] transition disabled:cursor-not-allowed disabled:opacity-50 ${
                    mode === 'extra-cover'
                      ? 'border-accent/60 bg-accent-soft/40 text-ink'
                      : 'border-line bg-panel-soft text-ink-2 hover:border-accent/40'
                  }`}
                >
                  首图是内容页，额外生成封面
                </button>
              </div>
              <p className="text-[11px] leading-5 text-ink-3">
                {mode === 'first-image-cover'
                  ? '首图作为封面槽位，其余原图作为内容页。'
                  : `保留全部 ${sourceImageCount} 张原图为内容页，额外生成 1 张封面。`}
              </p>
              {detection ? (
                <p className="text-[11px] leading-5 text-ink-3">
                  {detection.source === 'manual'
                    ? detection.reason.startsWith('手动设置：')
                      ? detection.reason
                      : `手动设置：${detection.reason}`
                    : `自动判断：${detection.reason}`}
                </p>
              ) : (
                <p className="text-[11px] leading-5 text-ink-3">打开项目后会自动判断首图是否为独立封面。</p>
              )}
              <p className="text-[11px] leading-5 text-warn">
                切换封面来源会清空封面建议、样图和已生成图片，需要重新确认封面。
              </p>
            </div>
            <div className="space-y-2 rounded-lg border border-line bg-subtle/25 px-2.5 py-2">
              <p className="text-[12px] font-medium text-ink">封面版式</p>
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { value: 'independent', label: '独立封面' },
                    { value: 'two-panel', label: '上下双格' },
                  ] as const
                ).map((item) => {
                  const active = (draft.coverLayout ?? 'independent') === item.value
                  return (
                    <button
                      key={item.value}
                      type="button"
                      disabled={busy || running}
                      onClick={() => onSetCoverLayout(item.value)}
                      className={`rounded-lg border px-2 py-1 text-[12px] transition disabled:cursor-not-allowed disabled:opacity-50 ${
                        active
                          ? 'border-accent/60 bg-accent-soft/40 text-ink'
                          : 'border-line bg-panel-soft text-ink-2 hover:border-accent/40'
                      }`}
                    >
                      {item.label}
                    </button>
                  )
                })}
              </div>
              <p className="text-[11px] leading-5 text-ink-3">
                {draft.coverLayout === 'two-panel'
                  ? '套用同款金句卡上下双格：上格标题文字+小场景，下格主视觉；仍只输出 1 张封面图。'
                  : '套用同款金句卡整页单格：顶部大标题、下方主视觉；仍只输出 1 张封面图。'}
              </p>
            </div>
            {coverSrc ? (
              <div className="flex items-start gap-2.5 rounded-lg border border-line bg-subtle/25 px-2.5 py-2">
                <img src={coverSrc} alt="原封面" className="h-24 w-[72px] shrink-0 rounded-md object-cover" />
                <div className="min-w-0 space-y-1">
                  <p className="text-[12px] font-medium text-ink">原封面</p>
                  <p className="text-[11px] leading-5 text-ink-3">
                    {draft.coverSource?.lines.length
                      ? `${draft.coverSource.lines.length} 行文字已备份`
                      : '还没有备份文字，跑一次封面节点会自动保存'}
                  </p>
                  {draft.coverSource?.lines.length ? (
                    <div className="flex flex-wrap gap-1">
                      {draft.coverSource.lines.slice(0, 6).map((line) => (
                        <span key={line} className="rounded bg-panel px-1 py-0.5 text-[11px] text-ink-3">
                          {line}
                        </span>
                      ))}
                    </div>
                  ) : null}
                  {draft.coverSource?.illustration ? (
                    <p className="line-clamp-2 text-[11px] leading-5 text-ink-3">{draft.coverSource.illustration}</p>
                  ) : null}
                </div>
              </div>
            ) : (
              <div className="rounded-lg border border-dashed border-line bg-subtle/25 px-2.5 py-2">
                <p className="text-[12px] font-medium text-ink">原笔记没有独立封面图</p>
                <p className="mt-0.5 text-[11px] leading-5 text-ink-3">
                  将按标题和文案直接生成封面，不会占用原图内容页。
                </p>
              </div>
            )}
            {draft.coverSpec ? (
              <div className="rounded-lg border border-line bg-subtle/25 px-2.5 py-2">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[12px] font-medium text-ink">封面拆解</p>
                  <Button size="sm" variant="ghost" disabled={busy || running} onClick={() => onRerollCoverCast()}>
                    重新随机人物
                  </Button>
                </div>
                <p className="mt-0.5 text-[11px] leading-5 text-ink-3">
                  已提取 {draft.coverSpec.characters.length} 个人物、{draft.coverSpec.elements.length} 项元素、
                  {draft.coverSpec.texts.length} 行文字；生成时全部重画，不复用原图。
                </p>
              </div>
            ) : null}
            {brief ? (
              <div className="space-y-2">
                {brief.titles.map((title, index) => (
                  <button
                    key={title}
                    type="button"
                    disabled={busy}
                    onClick={() => onSelectCoverTitle(index)}
                    className={`w-full rounded-lg border px-2.5 py-2 text-left text-[13px] leading-5 transition disabled:cursor-not-allowed disabled:opacity-50 ${
                      index === brief.selectedTitle
                        ? 'border-accent/60 bg-accent-soft/40 text-ink'
                        : 'border-line bg-panel-soft text-ink-2 hover:border-accent/40'
                    }`}
                  >
                    <span className="mr-1 text-[11px] text-ink-3">{index + 1}</span>
                    {title}
                  </button>
                ))}
                <button
                  key="none"
                  type="button"
                  disabled={busy}
                  onClick={() => onSelectCoverTitle(null)}
                  className={`w-full rounded-lg border px-2.5 py-2 text-left text-[13px] leading-5 transition disabled:cursor-not-allowed disabled:opacity-50 ${
                    brief.selectedTitle === null
                      ? 'border-accent/60 bg-accent-soft/40 text-ink'
                      : 'border-line bg-panel-soft text-ink-2 hover:border-accent/40'
                  }`}
                >
                  <span className="mr-1 text-[11px] text-ink-3">—</span>
                  不选标题
                  <span className="ml-1 text-[11px] text-ink-3">沿用原标题</span>
                </button>
              </div>
            ) : (
              <EmptyState
                icon={<Type className="h-6 w-6" />}
                title="还没有封面建议"
                description="先生成三条标题，选一条或不选标题确认后才能生成样图。"
              />
            )}
            {brief ? (
              <div className="space-y-1.5 rounded-lg border border-line bg-subtle/25 px-2.5 py-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] text-ink-3">封面文字（从上到下）</span>
                  <div className="flex items-center gap-1.5">
                    <label className="flex cursor-pointer items-center gap-1 text-[11px] text-ink-3 hover:text-ink">
                      <input
                        type="checkbox"
                        checked={brief.includeIssue === true}
                        disabled={busy}
                        onChange={(event) => onSetCoverIncludeIssue(event.target.checked)}
                        className="h-3 w-3 accent-accent disabled:cursor-not-allowed disabled:opacity-50"
                      />
                      显示期数
                    </label>
                    <button
                      type="button"
                      disabled={busy}
                      className="text-[11px] text-ink-3 hover:text-ink disabled:cursor-not-allowed disabled:opacity-50"
                      onClick={() => onAddCoverLine('series')}
                    >
                      +系列
                    </button>
                    {brief.includeIssue === true ? (
                      <button
                        type="button"
                        disabled={busy}
                        className="text-[11px] text-ink-3 hover:text-ink disabled:cursor-not-allowed disabled:opacity-50"
                        onClick={() => onAddCoverLine('badge')}
                      >
                        +期数
                      </button>
                    ) : null}
                  </div>
                </div>
                {visibleLines.map(({ line, originalIndex }) => (
                  <div key={`${originalIndex}-${line.role}`} className="flex items-center gap-1.5">
                    <span className="w-12 shrink-0 text-[11px] text-ink-3">{lineLabels[line.role] ?? '其他'}</span>
                    <input
                      value={line.text}
                      maxLength={line.role === 'title' ? 20 : 40}
                      disabled={busy}
                      onChange={(event) => onUpdateCoverLine(originalIndex, event.target.value)}
                      placeholder="这一行要画的文字"
                      className="w-full rounded-md border border-line bg-panel px-2 py-1 text-[12px] text-ink outline-none placeholder:text-ink-3 focus:border-accent"
                    />
                    {line.role === 'title' ? (
                      <span className="w-10 shrink-0 text-right text-[11px] tabular-nums text-ink-3">
                        {Array.from(line.text).length}/20
                      </span>
                    ) : null}
                    {line.role === 'title' ? null : (
                      <button
                        type="button"
                        aria-label="删除这一行"
                        disabled={busy}
                        className="shrink-0 px-1 text-[13px] text-ink-3 hover:text-warn disabled:cursor-not-allowed disabled:opacity-50"
                        onClick={() => onRemoveCoverLine(originalIndex)}
                      >
                        ×
                      </button>
                    )}
                  </div>
                ))}
                {draft.coverSource ? (
                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      type="button"
                      disabled={busy}
                      className="text-[11px] text-ink-3 hover:text-ink disabled:cursor-not-allowed disabled:opacity-50"
                      onClick={onResetCoverLines}
                    >
                      恢复原封面结构
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      className="text-[11px] text-ink-3 hover:text-ink disabled:cursor-not-allowed disabled:opacity-50"
                      onClick={onRestoreOriginalCover}
                    >
                      恢复原封面
                    </button>
                  </div>
                ) : null}
              </div>
            ) : null}
            {confirmed && coverDirty ? (
              <p className="text-[12px] text-warn">封面文字有改动，请重新确认封面并生成样图。</p>
            ) : null}
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="secondary"
                leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
                disabled={running || busy}
                onClick={onRunCover}
              >
                {brief ? '重新生成标题' : '生成封面标题'}
              </Button>
              <Button
                size="sm"
                variant="primary"
                disabled={!brief || running || (confirmed && !coverDirty)}
                title={confirmed && !coverDirty ? '已确认，修改封面文字后可重新确认' : undefined}
                onClick={onConfirmCover}
              >
                {confirmed && !coverDirty ? '已确认封面' : coverDirty && confirmed ? '重新确认封面' : '确认封面'}
              </Button>
            </div>
            <p className="text-[13px] leading-5 text-ink-3">
              {mode === 'first-image-cover'
                ? '首图作为封面槽位，批量生成时不会重复处理。'
                : `全部 ${sourceImageCount} 张原图保留为内容页，封面单独占 1 张输出槽位（共 ${sourceImageCount + 1} 张）。`}
            </p>
            <DetailSections sections={sections} />
            <div className="space-y-4 border-t border-line pt-4">
              {draft.analysis ? (
                <div className="space-y-2 rounded-lg border border-line bg-subtle/25 px-2.5 py-2">
                  <p className="text-[13px] leading-5 text-ink-2">{draft.analysis.summary}</p>
                  <div className="flex flex-wrap gap-1.5">
                    <Badge tone="info">{draft.analysis.insights.length} 条观察</Badge>
                    <Badge tone={draft.analysis.source === 'llm' ? 'success' : 'muted'}>
                      {draft.analysis.source === 'llm' ? '模型分析' : '规则分析'}
                    </Badge>
                  </div>
                </div>
              ) : (
                <EmptyState title="还没有分析结果" description="先完成内容拆解，再确认。" />
              )}
              {stale ? <p className="text-[12px] text-warn">分析结果已过期，先重新分析。</p> : null}
              <Button
                size="sm"
                variant="primary"
                leftIcon={<Check className="h-3.5 w-3.5" />}
                disabled={!draft.analysis || stale || isConfirmed(draft) || busy}
                onClick={onConfirm}
              >
                {isConfirmed(draft) ? '已确认文案' : '确认文案'}
              </Button>
              <p className="text-[11px] leading-5 text-ink-3">
                一键生成时会自动确认并按当前封面标题生成样图；停止后也可手动确认或修改。
              </p>
              <DetailSections sections={buildReviewDetails(draft)} />
            </div>
          </div>
        )
      }

      case 'sample': {
        const planSections = buildPlanDetails(draft)
        const checkSections = buildSampleCheckDetails(draft)
        return (
          <div className="space-y-4">
            {(draft.planVersion ?? 1) < 4 && draft.imagePlan.length > 0 ? (
              <div className="space-y-1.5 rounded-lg border border-warn/30 bg-warn-soft/50 px-2.5 py-2">
                <p className="text-[12px] leading-5 text-warn">
                  当前是旧版画面计划，需要先重新整理为金句卡才能生成样图。
                </p>
                {draft.noteContent ? (
                  <Button size="sm" variant="secondary" disabled={busy} onClick={() => void onRebuildCardPlans()}>
                    重新整理为金句卡
                  </Button>
                ) : null}
              </div>
            ) : null}
            <div className="space-y-2 rounded-lg border border-line bg-subtle/25 px-2.5 py-2">
              <p className="text-[11px] leading-5 text-ink-3">
                发布规格：小红书 3:4（1080×1440），生成图会自动适配白底金句卡模板；旧模板图片需要重新生成。
              </p>
              <label className="flex items-center gap-2 text-[12px] text-ink-2">
                <input
                  type="checkbox"
                  checked={generationConfig.useReference}
                  disabled={busy}
                  onChange={(event) => onUpdateConfig({ useReference: event.target.checked })}
                />
                参考原图（图生图）
              </label>
              <label className="flex items-center gap-2 text-[12px] text-ink-2">
                <input
                  type="checkbox"
                  checked={generationConfig.coverUseReference}
                  disabled={busy}
                  onChange={(event) => onUpdateConfig({ coverUseReference: event.target.checked })}
                />
                封面参考原图（只参考主体，重新构图）
              </label>
              <label className="flex items-start gap-2 text-[12px] text-ink-2">
                <span className="flex h-5 shrink-0 items-center">
                  <input
                    type="checkbox"
                    checked={generationConfig.coverHook === true}
                    disabled={busy}
                    onChange={(event) => onUpdateConfig({ coverHook: event.target.checked })}
                  />
                </span>
                <span className="flex flex-col">
                  <span className="leading-5">封面 3 秒钩子</span>
                  <span className="mt-0.5 text-[11px] leading-5 text-ink-3">
                    开启后封面标题候选、主标题和主视觉按前 3
                    秒反常识/冲突/利益点规则生成；只影响封面，默认关闭，切换后需重新生成封面建议。
                  </span>
                </span>
              </label>
              <div className="space-y-1">
                <p className="text-[11px] leading-5 text-ink-3">画风预设（写入下方画风补充，可继续修改）</p>
                <div className="flex flex-wrap gap-1">
                  {LINK_STYLE_PRESETS.map((preset) => {
                    const active = activeStyleId === preset.id
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        aria-pressed={active}
                        disabled={busy}
                        onClick={() => onUpdateConfig({ styleNote: preset.styleNote })}
                        className={
                          (active
                            ? 'rounded-md border border-accent/60 bg-accent-soft/40 px-2 py-0.5 text-[12px] text-ink'
                            : 'rounded-md border border-line bg-panel-soft px-2 py-0.5 text-[12px] text-ink-2 hover:border-accent/40') +
                          ' disabled:cursor-not-allowed disabled:opacity-50'
                        }
                      >
                        {preset.label}
                      </button>
                    )
                  })}
                </div>
              </div>
              <input
                value={generationConfig.styleNote}
                disabled={busy}
                onChange={(event) => onUpdateConfig({ styleNote: event.target.value })}
                placeholder="画风补充，可直接选择上方预设或自定义"
                className="w-full rounded-md border border-line bg-panel px-2 py-1 text-[12px] text-ink outline-none placeholder:text-ink-3 focus:border-accent"
              />
              <p className="text-[11px] leading-5 text-ink-3">
                画风以此处为准；原图画风影响明显时，可关闭“参考原图”。修改后会重置样图确认。
              </p>
              <input
                value={generationConfig.signature}
                disabled={busy}
                onChange={(event) => onUpdateConfig({ signature: event.target.value })}
                placeholder="内容页落款，例如 @豚啵啵；留空不显示"
                className="w-full rounded-md border border-line bg-panel px-2 py-1 text-[12px] text-ink outline-none placeholder:text-ink-3 focus:border-accent"
              />
              <p className="text-[11px] leading-5 text-ink-3">
                内容页右下角统一显示为「原创作者：{generationConfig.signature.trim() || '@…'}
                」的红色粗体落款；封面不显示落款。模型不绘制，留空不显示。
              </p>
            </div>
            <div className="space-y-2 rounded-lg border border-line bg-subtle/25 px-2.5 py-2">
              <p className="text-[12px] font-medium text-ink">内容卡版式</p>
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { value: 'follow', label: '跟随解析' },
                    { value: 'single', label: '只用单格' },
                    { value: 'double', label: '上下双格' },
                  ] as const
                ).map((item) => {
                  const active = (draft.contentLayout ?? 'follow') === item.value
                  return (
                    <button
                      key={item.value}
                      type="button"
                      disabled={busy || running}
                      onClick={() => onSetContentLayout(item.value)}
                      className={`rounded-lg border px-2 py-1 text-[12px] transition disabled:cursor-not-allowed disabled:opacity-50 ${
                        active
                          ? 'border-accent/60 bg-accent-soft/40 text-ink'
                          : 'border-line bg-panel-soft text-ink-2 hover:border-accent/40'
                      }`}
                    >
                      {item.label}
                    </button>
                  )
                })}
              </div>
              <p className="text-[11px] leading-5 text-ink-3">
                {draft.contentLayout === 'single'
                  ? '只用单格：每条事实独立成整页单格，1 页 1 格。'
                  : draft.contentLayout === 'double'
                    ? '上下双格：每两条相邻事实配一页上下双格，事实总数为奇数时最后一页用整页单格。'
                    : '跟随解析：严格按解析出的单/双格结构出图，不擅自改版式。'}
                切换会重新整理内容卡计划，并清空样图确认与已生成内容图。
              </p>
            </div>
            {sampleImage ? (
              <LinkImageGrid
                items={sampleItems}
                columns={2}
                onOpen={(index) => viewer.open(sampleItems, index, { allowDownload: true })}
              />
            ) : sampleSourceItem ? (
              <div className="space-y-2">
                <LinkImageGrid
                  items={[sampleSourceItem]}
                  columns={2}
                  onOpen={(index) => viewer.open([sampleSourceItem], index, { allowDownload: true })}
                />
                <Button
                  size="sm"
                  variant="primary"
                  leftIcon={<Play className="h-3.5 w-3.5" />}
                  disabled={generateDisabled}
                  title={generateBlockedReason ?? undefined}
                  onClick={() => onGenerateSample()}
                >
                  生成样图
                </Button>
              </div>
            ) : (
              <div className="space-y-2">
                <EmptyState
                  title="还没有样图"
                  description="原笔记没有独立封面图，将按封面文案额外生成一张封面，不占用原图内容页。"
                />
                <Button
                  size="sm"
                  variant="primary"
                  leftIcon={<Play className="h-3.5 w-3.5" />}
                  disabled={generateDisabled}
                  title={generateBlockedReason ?? undefined}
                  onClick={() => onGenerateSample()}
                >
                  生成样图
                </Button>
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              {sampleImage ? (
                <Button
                  size="sm"
                  variant="primary"
                  leftIcon={<Play className="h-3.5 w-3.5" />}
                  disabled={generateDisabled}
                  title={generateBlockedReason ?? undefined}
                  onClick={() => onGenerateSample()}
                >
                  重新生成样图
                </Button>
              ) : null}
              <Button
                size="sm"
                variant="secondary"
                leftIcon={<Check className="h-3.5 w-3.5" />}
                disabled={!hasSample || sampleConfirmed || busy || !isCoverConfirmed(draft)}
                title={
                  sampleConfirmed
                    ? '已确认，重新生成样图后自动解除'
                    : !hasSample
                      ? '先生成样图'
                      : !isCoverConfirmed(draft)
                        ? '先确认封面，再确认样图'
                        : undefined
                }
                onClick={() => onConfirmSample()}
              >
                确认样图
              </Button>
              {sampleConfirmed && batchReady.ready ? (
                <Button
                  size="sm"
                  variant="primary"
                  leftIcon={<Play className="h-3.5 w-3.5" />}
                  disabled={busy}
                  title={batchReady.reason ?? undefined}
                  onClick={() => onContinueGeneration()}
                >
                  开始批量生成（{batchReady.targets.length} 张）
                </Button>
              ) : null}
            </div>
            {sampleConfirmed ? (
              <p className="text-[12px] text-success">
                {batchReady.ready
                  ? '样图已确认，可以开始批量生成。'
                  : batchReady.reason === '没有待继续生成的内容卡片'
                    ? '样图已确认，已选内容卡片都已生成，可去「结果预览」查看。'
                    : '样图已确认，可以批量生成。'}
              </p>
            ) : hasSample ? (
              <p className="text-[11px] leading-5 text-ink-3">
                样图生成后会自动暂停等待判断；在样图节点或这里确认后，才会继续批量生成。
              </p>
            ) : null}
            <DetailSections sections={planSections} />
            <DetailSections sections={checkSections} />
          </div>
        )
      }

      case 'batch': {
        const sections = buildBatchDetails(draft)
        const selectedPages = currentPlans.filter((plan) => plan.role === 'page' && isDeliverySelected(plan))
        const pagePlans = currentPlans.filter((plan) => plan.role === 'page')
        const selectedDeliveryCount = selectedPages.length
        const contentCardMax = xhsContentCardMax(draft.deliveryConfig?.appendOutro === true)
        const selectableCount = Math.min(pagePlans.length, contentCardMax)
        const allDeliverySelected = pagePlans.length > 0 && selectedDeliveryCount >= selectableCount
        const selectedDoneCount = selectedPages.filter(isPlanComplete).length
        const singleReady = canGenerateSingleImage(draft)
        const imageGenerating = currentPlans.some((plan) => plan.status === 'generating')
        const batchBusy = pipelineBusy || running || imageGenerating
        const selectAllDisabled = busy || imageGenerating
        const selectAllTitle = selectAllDisabled
          ? '当前任务运行中，先停止或等待完成'
          : pagePlans.length > contentCardMax && !allDeliverySelected
            ? `最多勾选 ${contentCardMax} 张内容卡片，将全选前 ${contentCardMax} 张`
            : undefined
        const generationTargets = selectedGenerationTargets(draft)
        const pendingCount = generationTargets.continuePages.length
        const failedCount = selectedPages.filter((plan) => plan.status === 'error').length
        const canRegenerateBatch = canRegenerateSelection(draft)
        const regenerateCount = generationTargets.regeneratePages.length
        const canContinueBatch = batchReady.ready && !batchBusy
        const continueLabel =
          pendingCount === 0
            ? '继续生成剩余'
            : failedCount > 0 && pendingCount === failedCount
              ? `重试失败卡片（${pendingCount} 张）`
              : selectedDoneCount > 0 || failedCount > 0
                ? `继续生成剩余（${pendingCount} 张）`
                : `开始批量生成（${pendingCount} 张）`
        const continueTitle = batchBusy
          ? '批量生成中，先停止或等待完成'
          : (batchReady.reason ?? '只补当前勾选且未完成的卡片，已完成的不重做')
        const regenerateTitle = batchBusy
          ? '批量生成中，先停止或等待完成'
          : !sampleConfirmed
            ? '先确认样图后再重新生成内容卡片'
            : !singleReady
              ? '先确认文案和封面后再重新生成'
              : regenerateCount === 0
                ? '没有已完成或失败的已选内容卡片可重新生成'
                : `重做已选且已完成/失败的 ${regenerateCount} 张内容卡片，已完成和待生成卡片不动`
        return (
          <div className="space-y-4">
            <div className="grid grid-cols-3 gap-1.5">
              {[
                { label: '已选交付', value: `${deliveryState.done}/${deliveryState.total}` },
                { label: '失败', value: deliveryState.failed },
                { label: '本轮进度', value: node.progress ? `${node.progress.done}/${node.progress.total}` : '—' },
              ].map((item) => (
                <div key={item.label} className="rounded-lg border border-line bg-subtle/35 px-2 py-1.5">
                  <p className="font-mono text-[15px] font-semibold tabular-nums text-ink">{item.value}</p>
                  <p className="mt-0.5 text-[11px] text-ink-3">{item.label}</p>
                </div>
              ))}
            </div>
            {generatedItems.length > 0 ? (
              <LinkImageGrid
                items={generatedItems}
                onOpen={(index) => viewer.open(generatedItems, index, { allowDownload: true })}
              />
            ) : null}
            {imageGenerating ? (
              <p className="flex items-center gap-1.5 text-[12px] text-ink-3">
                <Spinner className="h-3 w-3" />
                生成中：
                {currentPlans
                  .filter((plan) => plan.status === 'generating')
                  .map((plan) => planRoleLabel(plan))
                  .join('、')}
              </p>
            ) : null}
            {currentPlans.length > 0 ? (
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[12px] font-medium text-ink">
                    卡片计划 · 交付已选 {selectedDeliveryCount}/{contentCardMax}
                  </p>
                  <div className="flex shrink-0 items-center gap-1">
                    {pagePlans.length > 0 ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={selectAllDisabled}
                        title={selectAllTitle}
                        onClick={() => onSetAllDeliverySelected(!allDeliverySelected)}
                      >
                        {allDeliverySelected ? '取消全选' : '全选'}
                      </Button>
                    ) : null}
                    {draft.noteContent ? (
                      <Button size="sm" variant="ghost" disabled={busy} onClick={() => void onRebuildCardPlans()}>
                        {(draft.planVersion ?? 1) < 4 ? '重新整理为金句卡' : '重新整理画面计划'}
                      </Button>
                    ) : null}
                  </div>
                </div>
                <p className="text-[11px] leading-5 text-ink-3">
                  封面固定参与交付；默认勾选前 3 张内容卡片，最多选 {contentCardMax}{' '}
                  张，批量生成、预览和导出只包含勾选的卡片。
                </p>
                {(draft.planVersion ?? 1) < 4 ? (
                  <p className="text-[11px] leading-5 text-warn">
                    当前是旧版卡片计划，需重新整理为金句卡后才能批量生成。
                  </p>
                ) : null}
                {currentPlans
                  .slice()
                  .sort((left, right) => left.index - right.index)
                  .map((plan) => {
                    const label =
                      plan.status === 'error'
                        ? `失败${plan.error ? `：${plan.error.slice(0, 18)}` : ''}`
                        : plan.status === 'done'
                          ? '已生成'
                          : plan.status === 'generating'
                            ? '生成中'
                            : plan.status === 'sample'
                              ? plan.role === 'cover'
                                ? '样图'
                                : '已生成'
                              : plan.stopped
                                ? '已停止'
                                : '待生成'
                    const actionLabel =
                      plan.role === 'cover'
                        ? plan.status === 'error' || plan.status === 'done' || plan.status === 'sample'
                          ? '重新生成样图'
                          : '生成样图'
                        : plan.status === 'error' || plan.status === 'done'
                          ? '重新生成'
                          : plan.stopped
                            ? '继续生成'
                            : '生成这张'
                    const checked = isDeliverySelected(plan)
                    const atDeliveryLimit = !checked && selectedDeliveryCount >= contentCardMax
                    const disabledReason =
                      busy || imageGenerating
                        ? '当前任务运行中，先停止或等待完成'
                        : !singleReady
                          ? !isCoverConfirmed(draft)
                            ? '先确认封面，再单张生成'
                            : !isConfirmed(draft)
                              ? '先确认文案，再单张生成'
                              : '分析已过期，请重新分析'
                          : plan.role === 'page' && !checked
                            ? '先勾选该卡片参与交付，再生成或重新生成'
                            : null
                    return (
                      <div
                        key={plan.index}
                        className="flex items-center justify-between rounded-lg border border-line bg-subtle/25 px-2.5 py-1.5"
                      >
                        <div className="flex min-w-0 flex-1 items-start gap-2">
                          {plan.role === 'page' ? (
                            <span className="flex h-5 shrink-0 items-center">
                              <input
                                type="checkbox"
                                aria-label={`卡片 ${plan.index} 参与交付`}
                                checked={checked}
                                disabled={busy || atDeliveryLimit}
                                title={
                                  busy
                                    ? '生成中，暂时不能调整勾选'
                                    : atDeliveryLimit
                                      ? `最多勾选 ${contentCardMax} 张内容卡片`
                                      : undefined
                                }
                                onChange={(event) => onSetDeliverySelected(plan.index, event.target.checked)}
                                className="h-3 w-3 shrink-0 disabled:cursor-not-allowed disabled:opacity-50"
                              />
                            </span>
                          ) : null}
                          <div className="min-w-0 flex-1">
                            <span className="block text-[12px] leading-5 text-ink-2">
                              {planRoleLabel(plan)} · {label}
                            </span>
                            {plan.error ? (
                              <p className="mt-0.5 text-[11px] leading-5 text-danger">{plan.error}</p>
                            ) : null}
                            {plan.structure?.panels.length ? (
                              <ul className="mt-0.5 space-y-0.5 text-[11px] leading-5 text-ink-3">
                                {plan.structure.panels.map((panel) => {
                                  const panelText = panel.textLineIndexes
                                    .map((lineIndex) => plan.textLines[lineIndex] ?? '')
                                    .filter(Boolean)
                                    .join(' ')
                                  const sources = panel.source?.imageIndexes ?? []
                                  return (
                                    <li
                                      key={`${plan.index}-${panel.position}-${panel.source?.factId ?? panel.content.slice(0, 12)}`}
                                      className="break-words"
                                    >
                                      {panel.position}：{panelText ? `${panelText.slice(0, 32)}` : '无文字'} · 画面：
                                      {panel.content.slice(0, 40)}
                                      {sources.length > 0
                                        ? ` · 原图 ${sources.map((sourceIndex) => sourceIndex + 1).join('/')}`
                                        : ''}
                                    </li>
                                  )
                                })}
                              </ul>
                            ) : null}
                          </div>
                        </div>
                        {plan.status === 'generating' ? (
                          <Button
                            size="sm"
                            variant="secondary"
                            leftIcon={<Square className="h-3 w-3" />}
                            onClick={() => onStopImage(plan.index)}
                          >
                            停止这张
                          </Button>
                        ) : (
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={Boolean(disabledReason)}
                            title={disabledReason ?? undefined}
                            onClick={() => onRetryImage(plan.index)}
                          >
                            {actionLabel}
                          </Button>
                        )}
                      </div>
                    )
                  })}
              </div>
            ) : null}
            {node.progress ? (
              <div className="flex items-center gap-2 text-[12px] text-ink-3">
                {running || imageGenerating ? <Spinner className="h-3 w-3" /> : null}
                本轮进度 {node.progress.done}/{node.progress.total}
              </div>
            ) : null}
            {!sampleConfirmed ? (
              <p className="text-[11px] leading-5 text-warn">
                {!isCoverConfirmed(draft)
                  ? '封面文案已修改，请先重新确认封面并生成样图。'
                  : !hasSample
                    ? '先确认样图，再批量生成。'
                    : draft.sampleCheck && !draft.sampleCheck.matched
                      ? '样图文字校对未通过，请回到「样图」检查并确认后再批量生成。'
                      : '样图配置已变化，请回到「样图」重新确认后再批量生成。'}
              </p>
            ) : null}
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="primary"
                leftIcon={<Play className="h-3.5 w-3.5" />}
                disabled={!canContinueBatch}
                title={continueTitle}
                onClick={() => onContinueGeneration()}
              >
                {continueLabel}
              </Button>
              <Button
                size="sm"
                variant="secondary"
                leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
                disabled={batchBusy || !canRegenerateBatch}
                title={regenerateTitle}
                onClick={() => onRegenerateSelected()}
              >
                重新生成已选（{regenerateCount} 张）
              </Button>
              {running || imageGenerating ? (
                <Button
                  size="sm"
                  variant="secondary"
                  leftIcon={<Square className="h-3.5 w-3.5" />}
                  onClick={() => onStop()}
                >
                  停止全部
                </Button>
              ) : null}
            </div>
            <p className="text-[11px] leading-5 text-ink-3">
              默认只生成勾选的前 3 张；已完成且有效的图会被跳过，未完成、失败或已停止的卡片会继续生成。
            </p>
            <p className="text-[11px] leading-5 text-ink-3">
              「继续生成剩余」只补当前勾选且未完成的内容卡片，失败、停止或刷新中断的卡片都会继续，已完成的不重做；「重新生成已选」只重做已完成/失败的已选内容卡片，不改封面和待生成卡片。
            </p>
            <p className="text-[11px] leading-5 text-ink-3">
              金句卡按原文事实规划，内容卡版式可在样图节点选择：跟随解析 / 只用单格 /
              上下双格；先确认样图，再生成剩余卡片。
            </p>
            <DetailSections sections={sections} />
          </div>
        )
      }

      case 'preview': {
        const sections = buildDeliveryDetails(draft)
        const ready = deliveryState.ready
        const appendOutro = draft.deliveryConfig?.appendOutro === true
        const title = ready
          ? '结果已经备好'
          : deliveryState.failed > 0
            ? `有 ${deliveryState.failed} 张生成失败`
            : deliveryState.generating > 0
              ? `还有 ${deliveryState.generating} 张正在生成`
              : deliveryState.missing > 0
                ? `还有 ${deliveryState.missing} 张未完成`
                : (deliveryState.reason ?? '暂不可导出')
        return (
          <div className="space-y-4">
            <div
              className={
                ready
                  ? 'rounded-xl border border-success/30 bg-success-soft/40 px-3 py-3'
                  : 'rounded-xl border border-warn/30 bg-warn-soft/40 px-3 py-3'
              }
            >
              <div className="flex items-center gap-2">
                <Eye className={`h-4 w-4 ${ready ? 'text-success' : 'text-warn'}`} />
                <p className="text-[14px] font-medium text-ink">{title}</p>
              </div>
              <p className="mt-1 text-[12px] leading-5 text-ink-3">
                已选交付 {deliveryState.done}/{deliveryState.total} 张（含封面
                {appendOutro ? '，另加 1 张固定收尾图' : ''}
                ）。弹窗里可以查看图片、复制 Markdown / JSON，并在全部已选图片完成后导出 ZIP。
              </p>
            </div>
            <label className="flex items-start gap-2 rounded-lg border border-line bg-subtle/25 px-2.5 py-2 text-[12px] leading-5 text-ink-2">
              <span className="flex h-5 shrink-0 items-center">
                <input
                  type="checkbox"
                  checked={appendOutro}
                  disabled={busy}
                  onChange={(event) => onUpdateDeliveryConfig({ appendOutro: event.target.checked })}
                />
              </span>
              <span>
                <span className="block font-medium text-ink">附加固定收尾图</span>
                开启后作为最后一张追加到交付图和导出包，计入 18 张上限；默认不启用。
              </span>
            </label>
            {draft.previewedAt ? (
              <p className="text-[11px] text-ink-3">上次打开：{formatDateTime(draft.previewedAt)}</p>
            ) : null}
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="primary"
                leftIcon={<Eye className="h-3.5 w-3.5" />}
                disabled={previewDisabledFor(draft) || busy}
                title={
                  busy
                    ? '当前任务运行中，先停止或等待完成'
                    : previewDisabledFor(draft)
                      ? '先确认文案并完成分析；角色替换模式需完成替换'
                      : ready
                        ? '打开结果预览'
                        : '可先查看文案和已有图片，未完成图片仍会提示缺图'
                }
                onClick={() => onPreview()}
              >
                预览结果
              </Button>
              <Button
                size="sm"
                variant={newArmed ? 'danger' : 'secondary'}
                disabled={busy}
                title={newArmed ? '再点一次确认新建，当前未保存的界面状态会被清空' : '清空当前界面并新建'}
                onClick={armNew}
              >
                {newArmed ? '确认新建' : '新建导入'}
              </Button>
            </div>
            <p className="text-[11px] leading-5 text-ink-3">
              弹窗支持预览、复制 Markdown / JSON 和导出 ZIP；导出前需完成全部已选图片。内容变化后需要重新分析并确认。
            </p>
            <DetailSections sections={sections} />
          </div>
        )
      }
    }
  }

  return (
    <div className="min-h-full">
      <WorkflowInspectorHeader
        index={node.definition.index}
        title={node.definition.title}
        icon={node.definition.icon}
        stage={node.definition.stage}
        status={node.status}
        statusLabel={LINK_STATUS_LABEL[node.status]}
        hint={node.definition.hint}
        meta={node.startedAt ? <Elapsed startedAt={node.startedAt} active={node.status === 'running'} /> : null}
      />

      {node.summary ? (
        <p className="border-b border-line bg-panel/40 px-4 py-2 text-[12px] leading-5 text-ink-3">{node.summary}</p>
      ) : null}

      {node.error ? (
        <div className="flex items-center gap-2 border-b border-danger/30 bg-danger-soft/60 px-4 py-2 text-[12px] leading-5 text-danger">
          <AlertTriangle className="mr-1 inline h-4 w-4 shrink-0" />
          <span className="flex-1">{node.error}</span>
          <button
            type="button"
            disabled={busy || running}
            title={busy || running ? '当前任务运行中，先停止再重试' : '重试当前节点'}
            className="inline-flex h-7 min-w-7 shrink-0 items-center justify-center rounded-md px-2 text-[12px] font-medium hover:bg-danger/10 disabled:cursor-not-allowed disabled:opacity-50"
            onClick={() => onRetry(node.id)}
          >
            重试
          </button>
        </div>
      ) : null}

      {error ? (
        <div className="flex items-center gap-2 border-b border-danger/30 bg-danger-soft/60 px-4 py-2 text-[12px] leading-5 text-danger">
          <AlertTriangle className="mr-1 inline h-4 w-4 shrink-0" />
          <span className="flex-1">{error}</span>
        </div>
      ) : null}

      {node.substeps.length > 0 ? (
        <WorkflowInspectorSection title="子步骤" className="px-4 py-3">
          <SubstepTimeline
            items={node.substeps.map((item) => ({
              id: item.id,
              label: item.label,
              status: item.status,
              done: item.done,
              total: item.total,
              detail: item.detail,
            }))}
          />
        </WorkflowInspectorSection>
      ) : null}

      <div className="border-t border-line px-4 py-3">{renderBody()}</div>
    </div>
  )
})
