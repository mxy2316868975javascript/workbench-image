import { AlertTriangle, Check, Eye, Play, RefreshCw, Sparkles, Square } from 'lucide-react'
import { useMemo } from 'react'
import { Badge, Button, EmptyState, Field, Input, Spinner } from '@/components/ui'
import { Elapsed } from '@/components/workflow/Elapsed'
import { SubstepTimeline } from '@/components/workflow/SubstepTimeline'
import { WorkflowInspectorHeader } from '@/components/workflow/WorkflowInspectorHeader'
import { WorkflowInspectorSection } from '@/components/workflow/WorkflowInspectorSection'
import type { LinkDraft } from '@/lib/link/types'
import { platformLabel } from '@/lib/link/types'
import { AnalysisPanels } from '../components/AnalysisPanels'
import { CommentTable } from '../components/CommentTable'
import { LoginPanel } from '../components/LoginPanel'
import { SourceCard } from '../components/SourceCard'
import {
  deriveLinkNodes,
  hasStaleAnalysis,
  isConfirmed,
  LINK_STATUS_LABEL,
  type LinkNodeId,
  type LinkRunMap,
} from './model'

const BODY_TITLE: Record<LinkNodeId, string> = {
  link: '链接输入',
  login: '登录说明',
  content: '内容概览',
  comments: '评论列表',
  clean: '清洗统计',
  analyze: '分析结果',
  review: '确认',
  preview: '结果预览',
}

export interface LinkInspectorProps {
  draft: LinkDraft
  run: LinkRunMap
  nodeId: LinkNodeId
  running: boolean
  error: string | null
  hasImageCache: boolean
  onSetUrl: (value: string) => void
  onStart: () => void
  onStop: () => void
  onRetry: (id: LinkNodeId) => void
  onConfirm: () => void
  onPreview: () => void
  onNew: () => void
}

export function LinkInspector({
  draft,
  run,
  nodeId,
  running,
  error,
  hasImageCache,
  onSetUrl,
  onStart,
  onStop,
  onRetry,
  onConfirm,
  onPreview,
  onNew,
}: LinkInspectorProps) {
  const nodes = useMemo(() => deriveLinkNodes({ draft, run }), [draft, run])
  const node = nodes.find((item) => item.id === nodeId) ?? nodes[0]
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
                loading={running}
                disabled={running || !draft.url}
                onClick={onStart}
              >
                开始抓取
              </Button>
              {running ? (
                <Button size="sm" variant="secondary" leftIcon={<Square className="h-3.5 w-3.5" />} onClick={onStop}>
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
            running={running}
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
              disabled={running}
              onClick={() => onRetry('content')}
            >
              重新抓取
            </Button>
          </div>
        ) : (
          <EmptyState title="还没有内容" description="抓取完成后会显示标题、作者、互动和配图。" />
        )

      case 'comments':
        return (
          <div className="space-y-3">
            {draft.stats ? (
              <div className="grid grid-cols-3 gap-1.5">
                {[
                  { label: '可见', value: draft.stats.visibleTotal },
                  { label: '主评论', value: draft.stats.topLevel },
                  { label: '回复', value: draft.stats.replies },
                ].map((item) => (
                  <div key={item.label} className="rounded-lg border border-line bg-subtle/35 px-2 py-1.5">
                    <p className="font-mono text-[13px] font-semibold tabular-nums text-ink">{item.value}</p>
                    <p className="mt-0.5 text-[9px] text-ink-3">{item.label}</p>
                  </div>
                ))}
              </div>
            ) : null}

            {node.progress ? (
              <div className="flex items-center gap-2 text-[10px] text-ink-3">
                <Spinner className="h-3 w-3" />
                已加载 {node.progress.done} / {node.progress.total}
              </div>
            ) : null}

            {draft.warnings.length > 0 ? (
              <div className="rounded-lg border border-warn/30 bg-warn-soft/50 px-2.5 py-2 text-[10px] leading-4 text-warn">
                {draft.warnings.map((warning) => (
                  <p key={warning}>{warning}</p>
                ))}
              </div>
            ) : null}

            <CommentTable comments={draft.comments} />

            <div className="flex flex-wrap gap-2">
              {running ? (
                <Button size="sm" variant="secondary" leftIcon={<Square className="h-3.5 w-3.5" />} onClick={onStop}>
                  停止
                </Button>
              ) : (
                <Button
                  size="sm"
                  variant="secondary"
                  leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
                  onClick={() => onRetry('comments')}
                >
                  重新抓取
                </Button>
              )}
            </div>
          </div>
        )

      case 'clean':
        return draft.stats ? (
          <div className="space-y-3">
            <div className="grid grid-cols-3 gap-1.5">
              {[
                { label: '可见', value: draft.stats.visibleTotal },
                { label: '主评论', value: draft.stats.topLevel },
                { label: '回复', value: draft.stats.replies },
                { label: '平台差', value: draft.stats.missing ?? '—' },
                { label: '广告', value: draft.stats.adCount },
                { label: '表情/空', value: draft.stats.emojiOnly + draft.stats.empty },
              ].map((item) => (
                <div key={item.label} className="rounded-lg border border-line bg-subtle/35 px-2 py-1.5">
                  <p className="font-mono text-[13px] font-semibold tabular-nums text-ink">{item.value}</p>
                  <p className="mt-0.5 text-[9px] text-ink-3">{item.label}</p>
                </div>
              ))}
            </div>

            {draft.stats.topIps.length > 0 ? (
              <WorkflowInspectorSection title="地域">
                <div className="flex flex-wrap gap-1">
                  {draft.stats.topIps.map((item) => (
                    <span key={item.name} className="rounded-md bg-subtle/70 px-1.5 py-0.5 text-[10px] text-ink-2">
                      {item.name} {item.count}
                    </span>
                  ))}
                </div>
              </WorkflowInspectorSection>
            ) : null}

            {draft.stats.dateBuckets.length > 0 ? (
              <WorkflowInspectorSection title="日期">
                <div className="space-y-1">
                  {draft.stats.dateBuckets.map((item) => (
                    <div key={item.date} className="flex items-center justify-between text-[10px] text-ink-2">
                      <span>{item.date}</span>
                      <span className="font-mono tabular-nums text-ink-3">{item.count}</span>
                    </div>
                  ))}
                </div>
              </WorkflowInspectorSection>
            ) : null}

            <Button
              size="sm"
              variant="secondary"
              leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
              onClick={() => onRetry('clean')}
            >
              重新清洗
            </Button>
          </div>
        ) : (
          <EmptyState title="还没有统计数据" description="评论抓取完成后会自动去重、打标和统计。" />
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
              <AnalysisPanels analysis={draft.analysis} topComments={draft.stats?.topComments ?? []} />
            ) : (
              <EmptyState
                icon={<Sparkles className="h-6 w-6" />}
                title="还没有分析"
                description="抓取评论后会自动做规则分析；配置文本模型后会补上笑点拆解和洞察。"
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
                  <Badge tone="accent">{draft.analysis.jokePairs.length} 组笑点</Badge>
                  <Badge tone="info">
                    {draft.analysis.categories.filter((item) => item.key !== 'other' && item.count > 0).length} 类评论
                  </Badge>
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
              disabled={!draft.analysis || stale || confirmed}
              onClick={onConfirm}
            >
              {confirmed ? '已确认' : '确认分析'}
            </Button>
            <p className="text-[9px] leading-4 text-ink-3">确认后会直接打开预览弹窗；内容变化后需要重新确认。</p>
          </div>
        )

      case 'preview':
        return (
          <div className="space-y-3">
            <div className="rounded-xl border border-success/30 bg-success-soft/40 px-3 py-3">
              <div className="flex items-center gap-2">
                <Eye className="h-4 w-4 text-success" />
                <p className="text-[12px] font-medium text-ink">结果已经备好</p>
              </div>
              <p className="mt-1 text-[10px] leading-4 text-ink-3">
                {draft.comments.length} 条评论，{draft.analysis?.jokePairs.length ?? 0}{' '}
                组笑点。弹窗里可以按概览、分析、评论查看，并复制 Markdown / JSON。
              </p>
            </div>
            {draft.previewedAt ? (
              <p className="text-[9px] text-ink-3">上次打开：{new Date(draft.previewedAt).toLocaleString('zh-CN')}</p>
            ) : null}
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="primary"
                leftIcon={<Eye className="h-3.5 w-3.5" />}
                disabled={!draft.analysis || !confirmed || stale}
                onClick={onPreview}
              >
                预览结果
              </Button>
              <Button size="sm" variant="secondary" onClick={onNew}>
                新建导入
              </Button>
            </div>
            <p className="text-[9px] leading-4 text-ink-3">
              只做弹窗预览和复制，不下载文件。内容变化后需要重新分析并确认。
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
