import { AlertTriangle, Check, Eye, Languages, Play, RefreshCw, Sparkles, Square } from 'lucide-react'
import { useMemo } from 'react'
import { useImageViewer } from '@/components/image-viewer'
import { Badge, Button, EmptyState, Field, Input, Spinner } from '@/components/ui'
import { Elapsed } from '@/components/workflow/Elapsed'
import { SubstepTimeline } from '@/components/workflow/SubstepTimeline'
import { WorkflowInspectorHeader } from '@/components/workflow/WorkflowInspectorHeader'
import { WorkflowInspectorSection } from '@/components/workflow/WorkflowInspectorSection'
import type { LinkImageLanguage } from '@/lib/link/generate'
import type { GenerationConfig, LinkDraft } from '@/lib/link/types'
import { platformLabel } from '@/lib/link/types'
import { AnalysisPanels } from '../components/AnalysisPanels'
import { LinkImageGrid, type LinkImageItem } from '../components/LinkImageGrid'
import { LoginPanel } from '../components/LoginPanel'
import { SourceCard } from '../components/SourceCard'
import {
  deriveLinkNodes,
  enGenerationProgress,
  generationProgress,
  hasEnSampleImage,
  hasSampleImage,
  hasStaleAnalysis,
  hasStaleTranslation,
  isConfirmed,
  isEnSampleConfirmed,
  isSampleConfirmed,
  LINK_STATUS_LABEL,
  type LinkNodeId,
  type LinkRunMap,
} from './model'

const BODY_TITLE: Record<LinkNodeId, string> = {
  link: '链接输入',
  login: '登录说明',
  content: '内容概览',
  clean: '内容归档',
  vision: '图片解析',
  analyze: '分析结果',
  review: '确认',
  sample: '生成样图',
  translate: '英文翻译',
  batch: '批量生成',
  'en-sample': '英文样图',
  'en-batch': '英文批量',
  preview: '结果预览',
  'en-preview': '英文预览',
}

export interface LinkInspectorProps {
  draft: LinkDraft
  run: LinkRunMap
  nodeId: LinkNodeId
  runningZh: boolean
  runningEn: boolean
  /** 任一链路、抓取流水线或历史恢复中 */
  busy: boolean
  error: string | null
  hasImageCache: boolean
  images: string[]
  generated: Record<number, string>
  generatedEn: Record<number, string>
  generatedPartial: Record<number, string>
  generatedPartialEn: Record<number, string>
  generationConfig: GenerationConfig
  onSetUrl: (value: string) => void
  onStart: () => void
  onStop: (language?: LinkImageLanguage) => void
  onRetry: (id: LinkNodeId) => void
  onRetryImage: (index: number, language: LinkImageLanguage) => void
  onConfirm: () => void
  onGenerateSample: (language: LinkImageLanguage) => void
  onConfirmSample: (language: LinkImageLanguage) => void
  onRunBatch: (language: LinkImageLanguage) => void
  onUpdateConfig: (patch: Partial<GenerationConfig>) => void
  onPreview: (language?: LinkImageLanguage) => void
  onNew: () => void
}

export function LinkInspector({
  draft,
  run,
  nodeId,
  runningZh,
  runningEn,
  busy,
  error,
  hasImageCache,
  images,
  generated,
  generatedEn,
  generatedPartial,
  generatedPartialEn,
  generationConfig,
  onSetUrl,
  onStart,
  onStop,
  onRetry,
  onRetryImage,
  onConfirm,
  onGenerateSample,
  onConfirmSample,
  onRunBatch,
  onUpdateConfig,
  onPreview,
  onNew,
}: LinkInspectorProps) {
  const nodes = useMemo(() => deriveLinkNodes({ draft, run }), [draft, run])
  const node = nodes.find((item) => item.id === nodeId) ?? nodes[0]
  const language: LinkImageLanguage =
    nodeId === 'en-sample' || nodeId === 'en-batch' || nodeId === 'en-preview' || nodeId === 'translate' ? 'en' : 'zh'
  const english = language === 'en'
  const running = english ? runningEn : runningZh
  const currentGenerated = english ? generatedEn : generated
  const currentPartial = english ? generatedPartialEn : generatedPartial
  const currentProgress = english ? enGenerationProgress(draft) : generationProgress(draft)
  const sampleConfirmed = english ? isEnSampleConfirmed(draft) : isSampleConfirmed(draft)
  const hasSample = english ? hasEnSampleImage(draft) : hasSampleImage(draft)
  const sampleCheck = english ? draft.enSampleCheck : draft.sampleCheck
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
  const sampleIndex = currentPlans[0]?.index ?? 0
  const sampleImage = currentGenerated[sampleIndex] ?? currentPartial[sampleIndex]
  const sampleItems = useMemo<LinkImageItem[]>(() => {
    const items: LinkImageItem[] = []
    if (sourceItems[0]) {
      items.push({ ...sourceItems[0], id: `sample-source-${sampleIndex}`, label: `原图 ${sampleIndex + 1}` })
    }
    if (sampleImage) {
      items.push({
        id: `sample-${sampleIndex}`,
        src: sampleImage,
        label: currentGenerated[sampleIndex] ? `样图 ${sampleIndex + 1}` : `生成中 ${sampleIndex + 1}`,
        alt: `样图 ${sampleIndex + 1}`,
        downloadName: `sample-${sampleIndex + 1}.png`,
      })
    }
    return items
  }, [sourceItems, currentGenerated, sampleImage, sampleIndex])
  const generatedItems = useMemo<LinkImageItem[]>(
    () =>
      currentPlans
        .map((plan): LinkImageItem | null => {
          const src = currentGenerated[plan.index] ?? currentPartial[plan.index]
          return src
            ? {
                id: `generated-${plan.index}`,
                src,
                label: currentGenerated[plan.index] ? `生成 ${plan.index + 1}` : `生成中 ${plan.index + 1}`,
                alt: `生成图 ${plan.index + 1}`,
                downloadName: `generated-${plan.index + 1}.png`,
              }
            : null
        })
        .filter((item): item is LinkImageItem => item !== null),
    [currentPlans, currentGenerated, currentPartial],
  )
  if (!node) return null
  const confirmed = isConfirmed(draft)
  const stale = hasStaleAnalysis(draft)

  const renderBody = () => {
    switch (node.id) {
      case 'link':
        return (
          <div className="space-y-3">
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
          </div>
        )

      case 'login':
        return (
          <LoginPanel
            platform={draft.platform}
            message={node.error ?? ''}
            running={busy}
            onRetry={() => onRetry('login')}
            onStop={onStop}
          />
        )

      case 'content':
        return draft.source ? (
          <div className="space-y-3">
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
          </div>
        ) : (
          <EmptyState title="还没有内容" description="抓取完成后会显示标题、作者、互动和配图。" />
        )

      case 'vision':
        return (
          <div className="space-y-3">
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
              <div className="space-y-2">
                <div className="flex flex-wrap gap-1.5">
                  <Badge tone="accent">{draft.noteContent.images.length} 张图</Badge>
                  <Badge tone="info">{draft.noteContent.segments.length} 段文案</Badge>
                  <Badge tone={draft.noteContent.quality.usable ? 'success' : 'warn'}>
                    {draft.noteContent.quality.usable ? '文案可用' : '文案偏少'}
                  </Badge>
                </div>
                <div className="space-y-1.5">
                  {draft.noteContent.images.map((image) => (
                    <div
                      key={image.id}
                      className="rounded-lg border border-line bg-subtle/25 px-2.5 py-2 text-[10px] leading-4"
                    >
                      <p className="font-medium text-ink">第 {image.index + 1} 张</p>
                      <p className="mt-0.5 whitespace-pre-wrap text-ink-3">
                        {image.textBlocks.map((block) => block.text).join(' / ') || '没有识别到文字'}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <EmptyState title="还没有解析图片" description="抓取完成后会自动逐图识别文字和画面。" />
            )}
            <Button
              size="sm"
              variant="secondary"
              leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
              disabled={running || !draft.source || images.length === 0}
              onClick={() => onRetry('vision')}
            >
              {draft.noteContent ? '重新解析图片' : '解析图片'}
            </Button>
          </div>
        )

      case 'clean':
        return draft.source ? (
          <div className="space-y-3">
            <div className="grid grid-cols-3 gap-1.5">
              {[
                { label: '配图', value: draft.source.imageUrls.length },
                { label: '标签', value: draft.source.tags.length },
                { label: '点赞', value: draft.source.stats.likes ?? '—' },
              ].map((item) => (
                <div key={item.label} className="rounded-lg border border-line bg-subtle/35 px-2 py-1.5">
                  <p className="font-mono text-[13px] font-semibold tabular-nums text-ink">{item.value}</p>
                  <p className="mt-0.5 text-[9px] text-ink-3">{item.label}</p>
                </div>
              ))}
            </div>

            {draft.source.tags.length > 0 ? (
              <WorkflowInspectorSection title="标签">
                <div className="flex flex-wrap gap-1">
                  {draft.source.tags.map((tag) => (
                    <span key={tag} className="rounded-md bg-subtle/70 px-1.5 py-0.5 text-[10px] text-ink-2">
                      #{tag}
                    </span>
                  ))}
                </div>
              </WorkflowInspectorSection>
            ) : null}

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

      case 'analyze':
        return (
          <div className="space-y-3">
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

      case 'review':
        return (
          <div className="space-y-3">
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

            <Button
              size="sm"
              variant="primary"
              leftIcon={<Check className="h-3.5 w-3.5" />}
              disabled={!draft.analysis || stale || confirmed || busy}
              onClick={onConfirm}
            >
              {confirmed ? '已确认' : '确认分析'}
            </Button>
            <p className="text-[9px] leading-4 text-ink-3">确认后会直接打开预览弹窗；内容变化后需要重新确认。</p>
          </div>
        )

      case 'sample':
      case 'en-sample':
        return (
          <div className="space-y-3">
            <div className="space-y-2 rounded-lg border border-line bg-subtle/25 px-2.5 py-2">
              <label className="flex items-center gap-2 text-[10px] text-ink-2">
                <input
                  type="checkbox"
                  checked={generationConfig.useReference}
                  onChange={(event) => onUpdateConfig({ useReference: event.target.checked })}
                />
                参考原图（图生图）
              </label>
              <input
                value={generationConfig.styleNote}
                onChange={(event) => onUpdateConfig({ styleNote: event.target.value })}
                placeholder="画风补充，例如：手绘插画、牛皮纸底色"
                className="w-full rounded-md border border-line bg-panel px-2 py-1 text-[10px] text-ink outline-none placeholder:text-ink-3 focus:border-accent"
              />
            </div>
            {sampleImage ? (
              <LinkImageGrid
                items={sampleItems}
                columns={2}
                onOpen={(index) => viewer.open(sampleItems, index, { allowDownload: true })}
              />
            ) : sourceItems[0] ? (
              <div className="space-y-2">
                <LinkImageGrid
                  items={sourceItems.slice(0, 1)}
                  columns={2}
                  onOpen={(index) => viewer.open(sourceItems.slice(0, 1), index, { allowDownload: true })}
                />
                <Button
                  size="sm"
                  variant="primary"
                  leftIcon={<Play className="h-3.5 w-3.5" />}
                  disabled={generateDisabled}
                  onClick={() => onGenerateSample(language)}
                >
                  {english ? '生成原图 1 的英文样图' : '生成原图 1 的样图'}
                </Button>
              </div>
            ) : (
              <EmptyState
                title={english ? '还没有英文样图' : '还没有样图'}
                description="按第 1 张原图生成一张，确认质量后再批量生成。"
              />
            )}
            {sampleCheck ? (
              <div className="rounded-lg border border-line bg-subtle/25 px-2.5 py-2 text-[10px] leading-4">
                <p className={sampleCheck.matched ? 'text-success' : 'text-warn'}>
                  {sampleCheck.matched
                    ? '文字校对通过'
                    : `文字校对：缺 ${sampleCheck.missing.length} 行 · 错 ${sampleCheck.mismatched.length} 处 · 多 ${sampleCheck.extra.length} 行`}
                </p>
                {sampleCheck.mismatched.slice(0, 3).map((item) => (
                  <p key={`${item.expected}-${item.actual}`} className="mt-1 text-ink-3">
                    应为「{item.expected}」→ 实际「{item.actual}」
                  </p>
                ))}
                {sampleCheck.missing.slice(0, 3).map((line) => (
                  <p key={line} className="mt-1 text-ink-3">
                    缺少「{line}」
                  </p>
                ))}
              </div>
            ) : null}
            <div className="flex flex-wrap gap-2">
              {sampleImage ? (
                <Button
                  size="sm"
                  variant="primary"
                  leftIcon={<Play className="h-3.5 w-3.5" />}
                  disabled={generateDisabled}
                  onClick={() => onGenerateSample(language)}
                >
                  {english ? '重新生成英文样图' : '重新生成样图'}
                </Button>
              ) : null}
              <Button
                size="sm"
                variant="secondary"
                leftIcon={<Check className="h-3.5 w-3.5" />}
                disabled={!hasSample || sampleConfirmed || busy}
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

      case 'translate':
        return (
          <div className="space-y-3">
            {node.status === 'running' ? (
              <div className="flex items-center gap-2 text-[10px] text-ink-3">
                <Spinner className="h-3 w-3" />
                翻译中 {node.substeps.find((item) => item.detail)?.detail ?? '…'}
              </div>
            ) : null}
            {draft.translation ? (
              <div className="space-y-2 rounded-lg border border-line bg-subtle/25 px-2.5 py-2">
                <p className="text-[11px] font-medium text-ink">{draft.translation.title || '英文标题'}</p>
                {draft.translation.paragraphs.length > 0 ? (
                  <div className="space-y-1">
                    {draft.translation.paragraphs.slice(0, 6).map((paragraph) => (
                      <p key={paragraph.id} className="text-[10px] leading-4 text-ink-3">
                        {paragraph.text}
                      </p>
                    ))}
                  </div>
                ) : null}
                {draft.translation.tags.length > 0 ? (
                  <div className="flex flex-wrap gap-1">
                    {draft.translation.tags.map((tag) => (
                      <span key={tag} className="rounded-md bg-subtle/70 px-1.5 py-0.5 text-[9px] text-ink-2">
                        #{tag}
                      </span>
                    ))}
                  </div>
                ) : null}
                <p className="text-[9px] text-ink-3">
                  {draft.translation.paragraphs.length} 段文案 · {Object.keys(draft.translation.imageLines).length}{' '}
                  张图的文字已翻译
                </p>
              </div>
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

      case 'batch':
      case 'en-batch': {
        const progress = currentProgress
        return (
          <div className="space-y-3">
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
            {currentPlans.some((plan) => plan.status === 'generating') ? (
              <p className="flex items-center gap-1.5 text-[10px] text-ink-3">
                <Spinner className="h-3 w-3" />
                生成中：
                {currentPlans
                  .filter((plan) => plan.status === 'generating')
                  .map((plan) => `第 ${plan.index + 1} 张`)
                  .join('、')}
              </p>
            ) : null}
            {currentPlans.some((plan) => plan.status === 'error' || plan.status === 'idle') ? (
              <div className="space-y-1">
                {currentPlans
                  .filter((plan) => plan.status === 'error' || plan.status === 'idle')
                  .slice(0, 10)
                  .map((plan) => (
                    <div
                      key={plan.index}
                      className="flex items-center justify-between rounded-lg border border-line bg-subtle/25 px-2.5 py-1.5"
                    >
                      <span className="text-[10px] text-ink-2">
                        第 {plan.index + 1} 张 · {plan.status === 'error' ? '生成失败' : '待生成'}
                      </span>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={busy || !sampleConfirmed}
                        onClick={() => onRetryImage(plan.index, language)}
                      >
                        重新生成
                      </Button>
                    </div>
                  ))}
              </div>
            ) : null}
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
                disabled={busy || !sampleConfirmed}
                onClick={() => onRunBatch(language)}
              >
                {english ? '批量生成英文图' : '批量生成剩余'}
              </Button>
              {running ? (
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
                ? `每张英文图对应一张原图；先确认英文样图，再生成剩余 ${Math.max(progress.total - progress.done, 0)} 张。`
                : `每张生成图对应一张原图；先确认样图，再生成剩余 ${Math.max(progress.total - progress.done, 0)} 张。`}
            </p>
          </div>
        )
      }

      case 'preview':
      case 'en-preview':
        return (
          <div className="space-y-3">
            <div className="rounded-xl border border-success/30 bg-success-soft/40 px-3 py-3">
              <div className="flex items-center gap-2">
                <Eye className="h-4 w-4 text-success" />
                <p className="text-[12px] font-medium text-ink">{english ? '英文结果已经备好' : '结果已经备好'}</p>
              </div>
              <p className="mt-1 text-[10px] leading-4 text-ink-3">
                {draft.source?.imageUrls.length ?? 0} 张原图，{Object.keys(currentGenerated).length} 张
                {english ? '英文生成图' : '生成图'}。弹窗里可以按交付、图片查看，并复制
                {english ? '英文 Markdown / JSON' : ' Markdown / JSON'}。
              </p>
            </div>
            {(english ? draft.enPreviewedAt : draft.previewedAt) ? (
              <p className="text-[9px] text-ink-3">
                上次打开：
                {new Date(english ? draft.enPreviewedAt : draft.previewedAt).toLocaleString('zh-CN')}
              </p>
            ) : null}
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="primary"
                leftIcon={<Eye className="h-3.5 w-3.5" />}
                disabled={
                  english ? !draft.translation || hasStaleTranslation(draft) : !draft.analysis || !confirmed || stale
                }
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

  return (
    <div className="min-h-full">
      <WorkflowInspectorHeader
        index={node.definition.index}
        title={node.definition.title}
        icon={node.definition.icon}
        status={node.status}
        statusLabel={LINK_STATUS_LABEL[node.status]}
        hint={node.definition.hint}
        meta={node.startedAt ? <Elapsed startedAt={node.startedAt} active={node.status === 'running'} /> : null}
      />

      {node.error ? (
        <div className="border-b border-danger/30 bg-danger-soft/60 px-4 py-2 text-[10px] leading-4 text-danger">
          <AlertTriangle className="mr-1 inline h-3 w-3" />
          {node.error}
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

      <WorkflowInspectorSection title={BODY_TITLE[node.id]} bordered className="px-4 py-3">
        {renderBody()}
      </WorkflowInspectorSection>
    </div>
  )
}
