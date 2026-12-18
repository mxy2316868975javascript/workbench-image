import { AlertTriangle, Check, Eye, Languages, Play, RefreshCw, Sparkles, Square, Type } from 'lucide-react'
import { memo, useMemo } from 'react'
import { useImageViewer } from '@/components/image-viewer'
import { Badge, Button, EmptyState, Field, Input, Spinner } from '@/components/ui'
import { Elapsed } from '@/components/workflow/Elapsed'
import { SubstepTimeline } from '@/components/workflow/SubstepTimeline'
import { WorkflowInspectorHeader } from '@/components/workflow/WorkflowInspectorHeader'
import { WorkflowInspectorSection } from '@/components/workflow/WorkflowInspectorSection'
import { formatDateTime } from '@/lib/date-time'
import type { LinkImageLanguage } from '@/lib/link/generate'
import { coverPlanOf, planRoleLabel } from '@/lib/link/plan-layout'
import { LINK_STYLE_PRESETS, stylePresetOf } from '@/lib/link/style-presets'
import type { GenerationConfig, LinkCoverMode, LinkDraft, LinkHealth } from '@/lib/link/types'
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
  buildTranslationDetails,
  buildVisionDetails,
} from './inspector-details'
import {
  canGenerateSingleImage,
  enGenerationProgress,
  generationProgress,
  hasEnSampleImage,
  hasSampleImage,
  hasStaleAnalysis,
  hasStaleTranslation,
  isConfirmed,
  isCoverConfirmed,
  isEnSampleConfirmed,
  isSampleConfirmed,
  LINK_STATUS_LABEL,
  type LinkNodeId,
  type LinkNodeView,
  type LinkRunMap,
  previewDisabledFor,
} from './model'

export interface LinkInspectorProps {
  draft: LinkDraft
  run: LinkRunMap
  nodes: LinkNodeView[]
  nodeId: LinkNodeId
  runningZh: boolean
  runningEn: boolean
  /** 任一链路、抓取流水线或历史恢复中 */
  busy: boolean
  /** 流水线/样图阶段锁；单张图片生成不阻塞其他图片操作 */
  pipelineBusy: boolean
  error: string | null
  enError: string | null
  health: LinkHealth | null
  historyCount: number
  generationConfig: GenerationConfig
  onSetUrl: (value: string) => void
  onStart: () => void
  onStop: (language?: LinkImageLanguage) => void
  onStopImage: (index: number, language: LinkImageLanguage) => void
  onRetry: (id: LinkNodeId) => void
  onRetryImage: (index: number, language: LinkImageLanguage) => void
  onConfirm: () => void
  onRunCover: () => void
  onSelectCoverTitle: (index: number | null) => void
  onUpdateCoverLine: (index: number, text: string) => void
  onAddCoverLine: (role: 'subtitle' | 'series' | 'badge') => void
  onRemoveCoverLine: (index: number) => void
  onResetCoverLines: () => void
  onRestoreOriginalCover: () => void
  onApplyCoverMode: (mode: LinkCoverMode) => void | Promise<void>
  onConfirmCover: () => void
  onGenerateSample: (language: LinkImageLanguage) => void
  onConfirmSample: (language: LinkImageLanguage) => void
  onRunBatch: (language: LinkImageLanguage) => void
  onUpdateConfig: (patch: Partial<GenerationConfig>) => void
  onPreview: (language?: LinkImageLanguage) => void
  onNew: () => void
}

export const LinkInspector = memo(function LinkInspector({
  draft,
  run,
  nodes,
  nodeId,
  runningZh,
  runningEn,
  busy,
  pipelineBusy,
  error,
  enError,
  health,
  historyCount,
  generationConfig,
  onSetUrl,
  onStart,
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
  onResetCoverLines,
  onRestoreOriginalCover,
  onApplyCoverMode,
  onConfirmCover,
  onGenerateSample,
  onConfirmSample,
  onRunBatch,
  onUpdateConfig,
  onPreview,
  onNew,
}: LinkInspectorProps) {
  // 图片态从 store 直接订阅，partial 高频更新不再触发整页重渲。
  const images = useLinkWorkflow((state) => state.images)
  const generated = useLinkWorkflow((state) => state.generated)
  const generatedEn = useLinkWorkflow((state) => state.generatedEn)
  const generatedPartial = useLinkWorkflow((state) => state.generatedPartial)
  const generatedPartialEn = useLinkWorkflow((state) => state.generatedPartialEn)
  const hasImageCache = images.some(Boolean)
  const node = nodes.find((item) => item.id === nodeId) ?? nodes[0]
  const activeStyleId = stylePresetOf(generationConfig.styleNote)?.id ?? null
  const language: LinkImageLanguage =
    nodeId === 'en-sample' || nodeId === 'en-batch' || nodeId === 'en-preview' || nodeId === 'translate' ? 'en' : 'zh'
  const english = language === 'en'
  const running = english ? runningEn : runningZh
  const currentGenerated = english ? generatedEn : generated
  const currentPartial = english ? generatedPartialEn : generatedPartial
  const currentProgress = english ? enGenerationProgress(draft) : generationProgress(draft)
  const sampleConfirmed = english ? isEnSampleConfirmed(draft) : isSampleConfirmed(draft)
  const hasSample = english ? hasEnSampleImage(draft) : hasSampleImage(draft)
  const generateDisabled =
    busy || !draft.noteContent || !isConfirmed(draft) || (english && (!draft.translation || hasStaleTranslation(draft)))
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
  const currentPlans = english ? draft.enImagePlan : draft.imagePlan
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
      const sampleLabel = english ? '英文封面样图' : '封面样图'
      items.push({
        id: `sample-${sampleIndex}`,
        src: sampleImage,
        label: currentGenerated[sampleIndex] ? sampleLabel : `${sampleLabel}生成中`,
        alt: sampleLabel,
        downloadName: `sample-${sampleIndex + 1}.png`,
      })
    }
    return items
  }, [sampleSourceItem, currentGenerated, sampleImage, sampleIndex, english])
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
                onChange={(event) => onSetUrl(event.target.value)}
                placeholder="https://xhslink.com/... 或 https://v.douyin.com/..."
              />
            </Field>
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={draft.platform === 'douyin' ? 'info' : draft.platform === 'xhs' ? 'accent' : 'muted'}>
                {platformLabel(draft.platform)}
              </Badge>
              {draft.platform ? <span className="text-[10px] text-ink-3">已识别平台</span> : null}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="primary"
                leftIcon={<Play className="h-3.5 w-3.5" />}
                loading={runningZh || runningEn}
                disabled={runningZh || runningEn || !draft.url}
                onClick={onStart}
              >
                开始抓取
              </Button>
              {runningZh || runningEn ? (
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
            <p className="text-[9px] leading-4 text-ink-3">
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
            <DetailSections sections={sections} />
            <Button
              size="sm"
              variant="secondary"
              leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
              disabled={busy}
              onClick={() => onRetry('content')}
            >
              重新抓取
            </Button>
          </div>
        ) : (
          <EmptyState title="还没有内容" description="抓取完成后会显示标题、作者、互动和配图。" />
        )
      }

      case 'vision': {
        const sections = buildVisionDetails(draft)
        return (
          <div className="space-y-4">
            {node.status === 'running' ? (
              <div className="flex items-center gap-2 text-[10px] text-ink-3">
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
            {draft.noteContent ? (
              <DetailSections sections={sections} />
            ) : (
              <EmptyState title="还没有解析图片" description="抓取完成后会自动逐图识别文字和画面。" />
            )}
            <Button
              size="sm"
              variant="secondary"
              leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
              disabled={running || !draft.source || images.filter(Boolean).length === 0}
              onClick={() => onRetry('vision')}
            >
              {draft.noteContent ? '重新解析图片' : '解析图片'}
            </Button>
          </div>
        )
      }

      case 'clean': {
        const sections = buildCleanDetails(draft)
        return draft.source ? (
          <div className="space-y-4">
            <DetailSections sections={sections} />
            <Button
              size="sm"
              variant="secondary"
              leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
              disabled={busy}
              onClick={() => onRetry('clean')}
            >
              重新清洗
            </Button>
          </div>
        ) : (
          <EmptyState title="还没有作品信息" description="抓取完成后会自动整理配图和元数据。" />
        )
      }

      case 'analyze': {
        const sections = buildAnalyzeDetails(draft)
        return (
          <div className="space-y-4">
            {stale ? (
              <div className="flex items-start gap-1.5 rounded-lg border border-warn/30 bg-warn-soft/50 px-2.5 py-2 text-[10px] leading-4 text-warn">
                <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
                内容已更新，当前分析结果已过期，需要重新分析。
              </div>
            ) : null}
            {node.status === 'running' ? (
              <div className="flex items-center gap-2 text-[10px] text-ink-3">
                <Spinner className="h-3 w-3" />
                分析中… {node.progress ? `${node.progress.done}/${node.progress.total}` : ''}
              </div>
            ) : null}
            {draft.platform === 'xhs' && !hasImageCache ? (
              <p className="text-[9px] leading-4 text-ink-3">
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
            <DetailSections sections={sections} />
            <Button
              size="sm"
              variant="secondary"
              leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
              disabled={running}
              onClick={() => onRetry('analyze')}
            >
              重新分析
            </Button>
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
          subtitle: '副标题',
          series: '系列',
          badge: '期数/条数',
          other: '其他',
        }
        const showOriginalCover = mode === 'first-image-cover' || externalCover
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
              <p className="text-[10px] font-medium text-ink">封面布局</p>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  disabled={busy || running}
                  onClick={() => onApplyCoverMode('first-image-cover')}
                  className={`rounded-lg border px-2 py-1 text-[10px] transition disabled:cursor-not-allowed disabled:opacity-50 ${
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
                  className={`rounded-lg border px-2 py-1 text-[10px] transition disabled:cursor-not-allowed disabled:opacity-50 ${
                    mode === 'extra-cover'
                      ? 'border-accent/60 bg-accent-soft/40 text-ink'
                      : 'border-line bg-panel-soft text-ink-2 hover:border-accent/40'
                  }`}
                >
                  首图是内容页，额外生成封面
                </button>
              </div>
              <p className="text-[9px] leading-4 text-ink-3">
                {mode === 'first-image-cover'
                  ? '首图作为封面槽位，其余原图作为内容页。'
                  : `保留全部 ${sourceImageCount} 张原图为内容页，额外生成 1 张封面（共 ${sourceImageCount + 1} 张）。`}
              </p>
              {detection ? (
                <p className="text-[9px] leading-4 text-ink-3">
                  {detection.source === 'manual'
                    ? detection.reason.startsWith('手动设置：')
                      ? detection.reason
                      : `手动设置：${detection.reason}`
                    : `自动判断：${detection.reason}`}
                </p>
              ) : (
                <p className="text-[9px] leading-4 text-ink-3">打开项目后会自动判断首图是否为独立封面。</p>
              )}
              <p className="text-[9px] leading-4 text-warn">
                切换布局会清空封面建议、样图和已生成图片，需要重新确认封面。
              </p>
            </div>
            {coverSrc ? (
              <div className="flex items-start gap-2.5 rounded-lg border border-line bg-subtle/25 px-2.5 py-2">
                <img src={coverSrc} alt="原封面" className="h-24 w-[72px] shrink-0 rounded-md object-cover" />
                <div className="min-w-0 space-y-1">
                  <p className="text-[10px] font-medium text-ink">原封面</p>
                  <p className="text-[9px] leading-4 text-ink-3">
                    {draft.coverSource?.lines.length
                      ? `${draft.coverSource.lines.length} 行文字已备份`
                      : '还没有备份文字，跑一次封面节点会自动保存'}
                  </p>
                  {draft.coverSource?.lines.length ? (
                    <div className="flex flex-wrap gap-1">
                      {draft.coverSource.lines.slice(0, 6).map((line) => (
                        <span key={line} className="rounded bg-panel px-1 py-0.5 text-[9px] text-ink-3">
                          {line}
                        </span>
                      ))}
                    </div>
                  ) : null}
                  {draft.coverSource?.illustration ? (
                    <p className="line-clamp-2 text-[9px] leading-4 text-ink-3">{draft.coverSource.illustration}</p>
                  ) : null}
                </div>
              </div>
            ) : (
              <div className="rounded-lg border border-dashed border-line bg-subtle/25 px-2.5 py-2">
                <p className="text-[10px] font-medium text-ink">原笔记没有独立封面图</p>
                <p className="mt-0.5 text-[9px] leading-4 text-ink-3">
                  将按标题和文案直接生成封面，不会占用原图内容页。
                </p>
              </div>
            )}
            {brief ? (
              <div className="space-y-2">
                {brief.titles.map((title, index) => (
                  <button
                    key={title}
                    type="button"
                    disabled={busy}
                    onClick={() => onSelectCoverTitle(index)}
                    className={`w-full rounded-lg border px-2.5 py-2 text-left text-[11px] leading-4 transition disabled:cursor-not-allowed disabled:opacity-50 ${
                      index === brief.selectedTitle
                        ? 'border-accent/60 bg-accent-soft/40 text-ink'
                        : 'border-line bg-panel-soft text-ink-2 hover:border-accent/40'
                    }`}
                  >
                    <span className="mr-1 text-[9px] text-ink-3">{index + 1}</span>
                    {title}
                  </button>
                ))}
                <button
                  key="none"
                  type="button"
                  disabled={busy}
                  onClick={() => onSelectCoverTitle(null)}
                  className={`w-full rounded-lg border px-2.5 py-2 text-left text-[11px] leading-4 transition disabled:cursor-not-allowed disabled:opacity-50 ${
                    brief.selectedTitle === null
                      ? 'border-accent/60 bg-accent-soft/40 text-ink'
                      : 'border-line bg-panel-soft text-ink-2 hover:border-accent/40'
                  }`}
                >
                  <span className="mr-1 text-[9px] text-ink-3">—</span>
                  不选标题
                  <span className="ml-1 text-[9px] text-ink-3">沿用原标题</span>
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
                  <span className="text-[9px] text-ink-3">封面文字（从上到下）</span>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      className="text-[9px] text-ink-3 hover:text-ink"
                      onClick={() => onAddCoverLine('subtitle')}
                    >
                      +副标题
                    </button>
                    <button
                      type="button"
                      className="text-[9px] text-ink-3 hover:text-ink"
                      onClick={() => onAddCoverLine('series')}
                    >
                      +系列
                    </button>
                    <button
                      type="button"
                      className="text-[9px] text-ink-3 hover:text-ink"
                      onClick={() => onAddCoverLine('badge')}
                    >
                      +期数
                    </button>
                  </div>
                </div>
                {brief.coverLines.map((line, index) => (
                  <div key={`${line.role}-${line.text}`} className="flex items-center gap-1.5">
                    <span className="w-12 shrink-0 text-[9px] text-ink-3">{lineLabels[line.role] ?? '其他'}</span>
                    <input
                      value={line.text}
                      maxLength={line.role === 'title' ? 20 : 40}
                      onChange={(event) => onUpdateCoverLine(index, event.target.value)}
                      placeholder="这一行要画的文字"
                      className="w-full rounded-md border border-line bg-panel px-2 py-1 text-[10px] text-ink outline-none placeholder:text-ink-3 focus:border-accent"
                    />
                    {line.role === 'title' ? (
                      <span className="w-10 shrink-0 text-right text-[9px] tabular-nums text-ink-3">
                        {Array.from(line.text).length}/20
                      </span>
                    ) : null}
                    {line.role === 'title' ? null : (
                      <button
                        type="button"
                        aria-label="删除这一行"
                        className="shrink-0 px-1 text-[11px] text-ink-3 hover:text-warn"
                        onClick={() => onRemoveCoverLine(index)}
                      >
                        ×
                      </button>
                    )}
                  </div>
                ))}
                {draft.coverSource ? (
                  <div className="flex flex-wrap gap-2 pt-1">
                    <button type="button" className="text-[9px] text-ink-3 hover:text-ink" onClick={onResetCoverLines}>
                      恢复原封面结构
                    </button>
                    <button
                      type="button"
                      className="text-[9px] text-ink-3 hover:text-ink"
                      onClick={onRestoreOriginalCover}
                    >
                      恢复原封面
                    </button>
                  </div>
                ) : null}
              </div>
            ) : null}
            <DetailSections sections={sections} />
            {confirmed && coverDirty ? (
              <p className="text-[10px] text-warn">封面文字有改动，重新确认后会重置封面样图。</p>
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
            <p className="text-[9px] leading-4 text-ink-3">
              {mode === 'first-image-cover'
                ? '首图作为封面槽位，批量生成时不会重复处理。'
                : `全部 ${sourceImageCount} 张原图保留为内容页，封面单独占 1 张输出槽位（共 ${sourceImageCount + 1} 张）。`}
            </p>
            <div className="space-y-4 border-t border-line pt-4">
              {draft.analysis ? (
                <div className="space-y-2 rounded-lg border border-line bg-subtle/25 px-2.5 py-2">
                  <p className="text-[11px] leading-5 text-ink-2">{draft.analysis.summary}</p>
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
              {stale ? <p className="text-[10px] text-warn">分析结果已过期，先重新分析。</p> : null}
              <DetailSections sections={buildReviewDetails(draft)} />
              <Button
                size="sm"
                variant="primary"
                leftIcon={<Check className="h-3.5 w-3.5" />}
                disabled={!draft.analysis || stale || isConfirmed(draft) || busy}
                onClick={onConfirm}
              >
                {isConfirmed(draft) ? '已确认文案' : '确认文案'}
              </Button>
              <p className="text-[9px] leading-4 text-ink-3">
                确认后会按当前封面标题自动生成样图；内容变化后需要重新确认。
              </p>
            </div>
          </div>
        )
      }

      case 'sample':
      case 'en-sample': {
        const planSections = buildPlanDetails(draft, language)
        const checkSections = buildSampleCheckDetails(draft, language)
        return (
          <div className="space-y-4">
            <div className="space-y-2 rounded-lg border border-line bg-subtle/25 px-2.5 py-2">
              <p className="text-[9px] leading-4 text-ink-3">
                发布规格：小红书 3:4（1080×1440），生成图会自动裁切规范；旧规格图片需要重新生成。
              </p>
              <label className="flex items-center gap-2 text-[10px] text-ink-2">
                <input
                  type="checkbox"
                  checked={generationConfig.useReference}
                  onChange={(event) => onUpdateConfig({ useReference: event.target.checked })}
                />
                参考原图（图生图）
              </label>
              <label className="flex items-center gap-2 text-[10px] text-ink-2">
                <input
                  type="checkbox"
                  checked={generationConfig.coverUseReference}
                  onChange={(event) => onUpdateConfig({ coverUseReference: event.target.checked })}
                />
                封面参考原图（只参考主体，重新构图）
              </label>
              <div className="space-y-1">
                <p className="text-[9px] leading-4 text-ink-3">画风预设（写入下方画风补充，可继续修改）</p>
                <div className="flex flex-wrap gap-1">
                  {LINK_STYLE_PRESETS.map((preset) => {
                    const active = activeStyleId === preset.id
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => onUpdateConfig({ styleNote: preset.styleNote })}
                        className={
                          active
                            ? 'rounded-md border border-accent/60 bg-accent-soft/40 px-2 py-0.5 text-[10px] text-ink'
                            : 'rounded-md border border-line bg-panel-soft px-2 py-0.5 text-[10px] text-ink-2 hover:border-accent/40'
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
                onChange={(event) => onUpdateConfig({ styleNote: event.target.value })}
                placeholder="画风补充，可直接选择上方预设或自定义"
                className="w-full rounded-md border border-line bg-panel px-2 py-1 text-[10px] text-ink outline-none placeholder:text-ink-3 focus:border-accent"
              />
              <p className="text-[9px] leading-4 text-ink-3">
                画风以此处为准；原图画风影响明显时，可关闭“参考原图”。修改后会重置样图确认。
              </p>
              <input
                value={generationConfig.signature}
                onChange={(event) => onUpdateConfig({ signature: event.target.value })}
                placeholder="图上署名，例如 @嗨 momo；留空则不署名"
                className="w-full rounded-md border border-line bg-panel px-2 py-1 text-[10px] text-ink outline-none placeholder:text-ink-3 focus:border-accent"
              />
            </div>
            <DetailSections sections={planSections} />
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
                  onClick={() => onGenerateSample(language)}
                >
                  {english ? '生成英文封面样图' : '生成封面样图'}
                </Button>
              </div>
            ) : (
              <div className="space-y-2">
                <EmptyState
                  title={english ? '还没有英文封面样图' : '还没有封面样图'}
                  description="原笔记没有独立封面图，将按封面文案额外生成一张封面，不占用原图内容页。"
                />
                <Button
                  size="sm"
                  variant="primary"
                  leftIcon={<Play className="h-3.5 w-3.5" />}
                  disabled={generateDisabled}
                  onClick={() => onGenerateSample(language)}
                >
                  {english ? '生成英文封面样图' : '生成封面样图'}
                </Button>
              </div>
            )}
            <DetailSections sections={checkSections} />
            <div className="flex flex-wrap gap-2">
              {sampleImage ? (
                <Button
                  size="sm"
                  variant="primary"
                  leftIcon={<Play className="h-3.5 w-3.5" />}
                  disabled={generateDisabled}
                  onClick={() => onGenerateSample(language)}
                >
                  {english ? '重新生成英文封面样图' : '重新生成封面样图'}
                </Button>
              ) : null}
              <Button
                size="sm"
                variant="secondary"
                leftIcon={<Check className="h-3.5 w-3.5" />}
                disabled={!hasSample || sampleConfirmed || busy}
                title={sampleConfirmed ? '已确认，重新生成样图后自动解除' : !hasSample ? '先生成样图' : undefined}
                onClick={() => onConfirmSample(language)}
              >
                {english ? '确认英文样图' : '确认样图'}
              </Button>
            </div>
            {sampleConfirmed ? (
              <p className="text-[10px] text-success">
                {english ? '英文样图已确认，可以批量生成英文图。' : '样图已确认，可以批量生成。'}
              </p>
            ) : hasSample ? (
              <p className="text-[9px] leading-4 text-ink-3">
                检查文字是否清晰、内容是否对应原图；确认后才会生成剩余图片。
              </p>
            ) : null}
          </div>
        )
      }

      case 'translate': {
        const sections = buildTranslationDetails(draft)
        return (
          <div className="space-y-4">
            {node.status === 'running' ? (
              <div className="flex items-center gap-2 text-[10px] text-ink-3">
                <Spinner className="h-3 w-3" />
                翻译中 {node.substeps.find((item) => item.detail)?.detail ?? '…'}
              </div>
            ) : null}
            {draft.translation ? (
              <DetailSections sections={sections} />
            ) : (
              <EmptyState title="还没有英文翻译" description="完成人工确认后，可以并行翻译英文文案和图上文字。" />
            )}
            <Button
              size="sm"
              variant="secondary"
              leftIcon={<Languages className="h-3.5 w-3.5" />}
              disabled={running || !draft.noteContent || !isConfirmed(draft)}
              onClick={() => onRetry('translate')}
            >
              {draft.translation ? '重新翻译' : '翻译成英文'}
            </Button>
          </div>
        )
      }

      case 'batch':
      case 'en-batch': {
        const progress = currentProgress
        const sections = buildBatchDetails(draft, language)
        // 中文单张只要求封面+文案已确认；英文仍要求英文样图已确认。
        const singleReady = english ? sampleConfirmed : canGenerateSingleImage(draft)
        const imageGenerating = currentPlans.some((plan) => plan.status === 'generating')
        return (
          <div className="space-y-4">
            <div className="grid grid-cols-3 gap-1.5">
              {[
                { label: '已生成', value: progress.done },
                { label: '总数', value: progress.total },
                { label: '失败', value: currentPlans.filter((plan) => plan.status === 'error').length },
              ].map((item) => (
                <div key={item.label} className="rounded-lg border border-line bg-subtle/35 px-2 py-1.5">
                  <p className="font-mono text-[13px] font-semibold tabular-nums text-ink">{item.value}</p>
                  <p className="mt-0.5 text-[9px] text-ink-3">{item.label}</p>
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
              <p className="flex items-center gap-1.5 text-[10px] text-ink-3">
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
                {currentPlans
                  .slice()
                  .sort((left, right) => left.index - right.index)
                  .slice(0, 10)
                  .map((plan) => {
                    const label =
                      plan.status === 'error'
                        ? '生成失败'
                        : plan.status === 'done'
                          ? '已生成'
                          : plan.status === 'generating'
                            ? '生成中'
                            : plan.status === 'sample'
                              ? plan.role === 'cover'
                                ? '样图'
                                : '已生成'
                              : '待生成'
                    const actionLabel =
                      plan.role === 'cover'
                        ? plan.status === 'error' || plan.status === 'done' || plan.status === 'sample'
                          ? '重新生成样图'
                          : '生成封面'
                        : plan.status === 'error' || plan.status === 'done'
                          ? '重新生成'
                          : '生成这张'
                    return (
                      <div
                        key={plan.index}
                        className="flex items-center justify-between rounded-lg border border-line bg-subtle/25 px-2.5 py-1.5"
                      >
                        <span className="text-[10px] text-ink-2">
                          {planRoleLabel(plan)} · {label}
                        </span>
                        {plan.status === 'generating' ? (
                          <Button
                            size="sm"
                            variant="secondary"
                            leftIcon={<Square className="h-3 w-3" />}
                            onClick={() => onStopImage(plan.index, language)}
                          >
                            停止这张
                          </Button>
                        ) : (
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={pipelineBusy || !singleReady}
                            onClick={() => onRetryImage(plan.index, language)}
                          >
                            {actionLabel}
                          </Button>
                        )}
                      </div>
                    )
                  })}
              </div>
            ) : null}
            <DetailSections sections={sections} />
            <p className="text-[9px] leading-4 text-ink-3">
              {english
                ? '可先对任意一张点「生成这张」看效果；批量仍需确认英文样图。'
                : '可先对任意一张点「生成这张」看效果；批量仍需确认样图。'}
            </p>
            {!sampleConfirmed ? (
              <p className="text-[9px] leading-4 text-warn">
                {english
                  ? hasSample
                    ? '英文样图配置已变化，请回到「英文样图」重新确认后再批量生成。'
                    : '先确认英文样图，再批量生成英文图。'
                  : hasSample
                    ? '样图配置已变化，请回到「生成样图」重新确认后再批量生成。'
                    : '先确认样图，再批量生成。'}
              </p>
            ) : null}
            {node.progress ? (
              <div className="flex items-center gap-2 text-[10px] text-ink-3">
                {running ? <Spinner className="h-3 w-3" /> : null}
                进度 {node.progress.done}/{node.progress.total}
              </div>
            ) : null}
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="primary"
                leftIcon={<Play className="h-3.5 w-3.5" />}
                disabled={pipelineBusy || !sampleConfirmed}
                onClick={() => onRunBatch(language)}
              >
                {english ? '批量生成英文图' : '批量生成剩余'}
              </Button>
              {running || imageGenerating ? (
                <Button
                  size="sm"
                  variant="secondary"
                  leftIcon={<Square className="h-3.5 w-3.5" />}
                  onClick={() => onStop(language)}
                >
                  停止
                </Button>
              ) : null}
            </div>
            <p className="text-[9px] leading-4 text-ink-3">
              {english
                ? '内容页对应原图，封面由封面文案生成；先确认英文样图，再生成剩余内容页。'
                : '内容页对应原图，封面由封面文案生成；先确认样图，再生成剩余内容页。'}
            </p>
          </div>
        )
      }

      case 'preview':
      case 'en-preview': {
        const sections = buildDeliveryDetails(draft, language)
        return (
          <div className="space-y-4">
            <div className="rounded-xl border border-success/30 bg-success-soft/40 px-3 py-3">
              <div className="flex items-center gap-2">
                <Eye className="h-4 w-4 text-success" />
                <p className="text-[12px] font-medium text-ink">{english ? '英文结果已经备好' : '结果已经备好'}</p>
              </div>
              <p className="mt-1 text-[10px] leading-4 text-ink-3">
                {currentPlans.length} 张输出（含封面），{Object.keys(currentGenerated).length} 张
                {english ? '英文生成图' : '生成图'}。弹窗里可以按交付、图片查看，并复制
                {english ? '英文 Markdown / JSON' : ' Markdown / JSON'}。
              </p>
            </div>
            {(english ? draft.enPreviewedAt : draft.previewedAt) ? (
              <p className="text-[9px] text-ink-3">
                上次打开：
                {formatDateTime(english ? draft.enPreviewedAt : draft.previewedAt)}
              </p>
            ) : null}
            <DetailSections sections={sections} />
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="primary"
                leftIcon={<Eye className="h-3.5 w-3.5" />}
                disabled={previewDisabledFor(draft, language)}
                onClick={() => onPreview(language)}
              >
                {english ? '预览英文结果' : '预览结果'}
              </Button>
              <Button size="sm" variant="secondary" onClick={onNew}>
                新建导入
              </Button>
            </div>
            <p className="text-[9px] leading-4 text-ink-3">
              {english
                ? '只做弹窗预览和复制，不下载文件。内容变化后需要重新翻译。'
                : '只做弹窗预览和复制，不下载文件。内容变化后需要重新分析并确认。'}
            </p>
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
        <p className="border-b border-line bg-panel/40 px-4 py-2 text-[10px] leading-4 text-ink-3">{node.summary}</p>
      ) : null}

      {node.error ? (
        <div className="border-b border-danger/30 bg-danger-soft/60 px-4 py-2 text-[10px] leading-4 text-danger">
          <AlertTriangle className="mr-1 inline h-3 w-3" />
          {node.error}
        </div>
      ) : null}

      {!english && error ? (
        <div className="flex items-center gap-2 border-b border-danger/30 bg-danger-soft/60 px-4 py-2 text-[10px] leading-4 text-danger">
          <AlertTriangle className="mr-1 inline h-3 w-3 shrink-0" />
          <span className="flex-1">{error}</span>
          <button
            type="button"
            className="shrink-0 rounded px-1.5 py-0.5 text-[9px] hover:bg-danger/10"
            onClick={() => onRetry(node.id)}
          >
            重试
          </button>
        </div>
      ) : null}

      {english && enError ? (
        <div className="flex items-center gap-2 border-b border-danger/30 bg-danger-soft/60 px-4 py-2 text-[10px] leading-4 text-danger">
          <AlertTriangle className="mr-1 inline h-3 w-3 shrink-0" />
          <span className="flex-1">{enError}</span>
          <button
            type="button"
            className="shrink-0 rounded px-1.5 py-0.5 text-[9px] hover:bg-danger/10"
            onClick={() => onRetry('translate')}
          >
            重试
          </button>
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
