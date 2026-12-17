import { Download, ImagePlus, Play, Plus, RefreshCw, Square, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useImageViewer } from '@/components/image-viewer'
import { Badge, Button, Field, Input, Select, Spinner, Textarea } from '@/components/ui'
import { WorkflowInspectorHeader } from '@/components/workflow/WorkflowInspectorHeader'
import { WorkflowInspectorSection } from '@/components/workflow/WorkflowInspectorSection'
import { evaluateGrowthImageCheck } from '@/lib/growth/image-lines'
import { scheduleRows } from '@/lib/growth/schedule'
import {
  GROWTH_MONETIZATION_KINDS,
  type GrowthAccountPlan,
  type GrowthDraft,
  type GrowthLanguage,
  type GrowthMonetizationKind,
  type GrowthPost,
  type GrowthScheduleItem,
  growthKindLabel,
  growthLanguageLabel,
} from '@/lib/growth/types'
import {
  isAccountConfirmed,
  isAccountFresh,
  isContentConfirmed,
  isMaintenanceFresh,
  isMonetizationFresh,
  isNicheConfirmed,
  isNicheFresh,
  isPostsFresh,
  isResearchConfirmed,
  isResearchFresh,
} from '@/lib/growth/version'
import { buildGrowthDetails } from './inspector-details'
import {
  canRunNode,
  GROWTH_NODE_DEFINITIONS,
  GROWTH_STATUS_LABEL,
  type GrowthNodeId,
  type GrowthNodeView,
  type GrowthRunMap,
} from './model'

interface GrowthInspectorProps {
  draft: GrowthDraft
  run: GrowthRunMap
  nodes: GrowthNodeView[]
  nodeId: GrowthNodeId
  busy: boolean
  error: string | null
  logoUrl: string | null
  postImages: Record<string, string>
  imagePartials: Record<string, string>
  onSetLanguage: (language: GrowthLanguage) => void
  onSetNicheInput: (value: string) => void
  onGenerateNiche: () => void
  onConfirmNiche: () => void
  onUpdateAccountField: (field: keyof GrowthAccountPlan, value: string) => void
  onGenerateAccount: () => void
  onGenerateLogo: () => void
  onConfirmAccount: () => void
  onAddReference: (input: { text: string; url?: string; note?: string }) => void
  onRemoveReference: (id: string) => void
  onRunResearch: () => void
  onConfirmResearch: () => void
  onSetPostCount: (count: number) => void
  onGeneratePosts: () => void
  onUpdatePost: (
    id: string,
    patch: Partial<
      Pick<
        GrowthPost,
        'hook' | 'caption' | 'tags' | 'cta' | 'imagePrompt' | 'imageTitle' | 'imageSubtitle' | 'imagePoints'
      >
    >,
  ) => void
  onRemovePost: (id: string) => void
  onConfirmContent: () => void
  onGeneratePostImage: (postId: string) => void
  onGenerateAllImages: () => void
  onStop: () => void
  onSetStartDate: (date: string) => void
  onBuildSchedule: (perDay: number) => void
  onUpdateScheduleItem: (postId: string, patch: Partial<Pick<GrowthScheduleItem, 'day' | 'time'>>) => void
  onGenerateMaintenance: () => void
  onGenerateMonetization: () => void
  onSelectMonetizationKind: (kind: GrowthMonetizationKind) => void
  onPreview: () => void
  onExport: () => void
  onCopy: (text: string) => void
}

function DetailList({ fields }: { fields: Array<{ label: string; value: string }> }) {
  return (
    <dl className="space-y-2">
      {fields.map((field) => (
        <div key={field.label} className="grid grid-cols-[76px_minmax(0,1fr)] gap-2 text-[11px] leading-5">
          <dt className="text-ink-3">{field.label}</dt>
          <dd className="break-words text-ink-2">{field.value}</dd>
        </div>
      ))}
    </dl>
  )
}

export function GrowthInspector(props: GrowthInspectorProps) {
  const {
    draft,
    run,
    nodes,
    nodeId,
    busy,
    error,
    logoUrl,
    postImages,
    imagePartials,
    onSetLanguage,
    onSetNicheInput,
    onGenerateNiche,
    onConfirmNiche,
    onUpdateAccountField,
    onGenerateAccount,
    onGenerateLogo,
    onConfirmAccount,
    onAddReference,
    onRemoveReference,
    onRunResearch,
    onConfirmResearch,
    onSetPostCount,
    onGeneratePosts,
    onUpdatePost,
    onRemovePost,
    onConfirmContent,
    onGeneratePostImage,
    onGenerateAllImages,
    onStop,
    onSetStartDate,
    onBuildSchedule,
    onUpdateScheduleItem,
    onGenerateMaintenance,
    onGenerateMonetization,
    onSelectMonetizationKind,
    onPreview,
    onExport,
    onCopy,
  } = props

  const viewer = useImageViewer()
  const [refText, setRefText] = useState('')
  const [refUrl, setRefUrl] = useState('')
  const [refNote, setRefNote] = useState('')
  const [perDay, setPerDay] = useState(1)
  const node = nodes.find((item) => item.id === nodeId)
  const definition = GROWTH_NODE_DEFINITIONS[nodeId]
  const nodeRun = run[nodeId]
  const details = useMemo(() => buildGrowthDetails(draft)[nodeId], [draft, nodeId])
  const rows = useMemo(() => scheduleRows(draft), [draft])

  if (!node) return null

  const generating = nodeRun?.status === 'running'
  const submitReference = () => {
    if (!refText.trim()) return
    onAddReference({ text: refText, url: refUrl, note: refNote })
    setRefText('')
    setRefUrl('')
    setRefNote('')
  }

  return (
    <div className="flex flex-col gap-5 p-4">
      <WorkflowInspectorHeader
        index={definition.index}
        title={definition.title}
        icon={definition.icon}
        stage={definition.stage}
        status={node.status}
        statusLabel={GROWTH_STATUS_LABEL[node.status]}
        hint={definition.hint}
        meta={`${draft.posts.length} 条文案`}
      />

      {error ? (
        <p
          role="alert"
          className="rounded-lg border border-danger/30 bg-danger-soft/60 px-2.5 py-1.5 text-[11px] text-danger"
        >
          {error}
        </p>
      ) : null}

      <WorkflowInspectorSection title="内容语言">
        <div className="flex items-center gap-2">
          <Select
            value={draft.language}
            onChange={(event) => onSetLanguage(event.target.value === 'zh' ? 'zh' : 'en')}
            disabled={busy}
            aria-label="内容语言"
            className="h-8 text-xs"
          >
            <option value="en">{growthLanguageLabel('en')}（面向 Instagram）</option>
            <option value="zh">{growthLanguageLabel('zh')}</option>
          </Select>
          <Button
            size="sm"
            variant="ghost"
            disabled={busy || generating}
            loading={generating}
            leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
            onClick={() => {
              if (nodeId === 'niche') onGenerateNiche()
              else if (nodeId === 'account') onGenerateAccount()
              else if (nodeId === 'research') onRunResearch()
              else if (nodeId === 'remix') onGeneratePosts()
              else if (nodeId === 'engage') onGenerateMaintenance()
              else if (nodeId === 'monetize') onGenerateMonetization()
              else if (nodeId === 'visual') onGenerateAllImages()
            }}
          >
            {nodeId === 'visual' ? '生成全部配图' : '继续当前步骤'}
          </Button>
        </div>
      </WorkflowInspectorSection>

      {nodeId === 'niche' ? (
        <>
          <WorkflowInspectorSection title="细分领域">
            <Field label="大方向" htmlFor="growth-niche-input" hint="例如：AI 生产力、健身、商业、颜值优化">
              <Textarea
                id="growth-niche-input"
                value={draft.nicheInput}
                onChange={(event) => onSetNicheInput(event.target.value)}
                placeholder="填写你想做的细分领域"
                disabled={busy}
                rows={2}
              />
            </Field>
            <div className="mt-3 flex items-center gap-2">
              <Button
                size="sm"
                variant="primary"
                disabled={busy || !draft.nicheInput.trim()}
                loading={generating}
                leftIcon={<Play className="h-3.5 w-3.5" />}
                onClick={onGenerateNiche}
              >
                生成定位方案
              </Button>
              <Button
                size="sm"
                variant="secondary"
                disabled={busy || !isNicheFresh(draft) || isNicheConfirmed(draft)}
                onClick={onConfirmNiche}
              >
                {isNicheConfirmed(draft) ? '已确认定位' : '确认定位'}
              </Button>
            </div>
          </WorkflowInspectorSection>
          {draft.nicheBrief ? (
            <WorkflowInspectorSection title="定位方案">
              <DetailList
                fields={[
                  { label: '细分领域', value: draft.nicheBrief.niche },
                  { label: '目标受众', value: draft.nicheBrief.audience },
                  { label: '一句话定位', value: draft.nicheBrief.positioning },
                  { label: '内容支柱', value: draft.nicheBrief.pillars.join('、') },
                  { label: '关键词', value: draft.nicheBrief.keywords.join('、') },
                ]}
              />
            </WorkflowInspectorSection>
          ) : null}
        </>
      ) : null}

      {nodeId === 'account' ? (
        <WorkflowInspectorSection title="账号包装">
          {!draft.account ? (
            <div className="space-y-2">
              <p className="text-[11px] text-ink-3">先确认定位，再生成账号名、用户名、简介和 logo 提示词。</p>
              <Button
                size="sm"
                variant="primary"
                disabled={busy || !isNicheConfirmed(draft)}
                loading={generating}
                onClick={onGenerateAccount}
              >
                生成账号包装
              </Button>
            </div>
          ) : (
            <div className="space-y-3">
              <Field label="显示名" htmlFor="growth-account-name">
                <Input
                  id="growth-account-name"
                  value={draft.account.displayName}
                  onChange={(event) => onUpdateAccountField('displayName', event.target.value)}
                  disabled={busy}
                />
              </Field>
              <Field label="用户名" htmlFor="growth-account-username">
                <Input
                  id="growth-account-username"
                  value={draft.account.username}
                  onChange={(event) =>
                    onUpdateAccountField('username', event.target.value.replace(/[^a-zA-Z0-9._]/g, ''))
                  }
                  disabled={busy}
                />
              </Field>
              <Field label="简介" htmlFor="growth-account-bio">
                <Textarea
                  id="growth-account-bio"
                  value={draft.account.bio}
                  onChange={(event) => onUpdateAccountField('bio', event.target.value)}
                  disabled={busy}
                  rows={3}
                />
              </Field>
              <Field label="Logo 提示词" htmlFor="growth-account-logo">
                <Textarea
                  id="growth-account-logo"
                  value={draft.account.logoPrompt}
                  onChange={(event) => onUpdateAccountField('logoPrompt', event.target.value)}
                  disabled={busy}
                  rows={2}
                />
              </Field>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={busy || !draft.account.logoPrompt.trim()}
                  loading={draft.logoStatus === 'generating'}
                  leftIcon={<ImagePlus className="h-3.5 w-3.5" />}
                  onClick={onGenerateLogo}
                >
                  {logoUrl ? '重新生成 Logo' : '生成 Logo'}
                </Button>
                <Button
                  size="sm"
                  variant="primary"
                  disabled={busy || !isAccountFresh(draft) || isAccountConfirmed(draft)}
                  onClick={onConfirmAccount}
                >
                  {isAccountConfirmed(draft) ? '已确认包装' : '确认包装'}
                </Button>
              </div>
              {draft.logoStatus === 'generating' ? (
                <p className="flex items-center gap-1.5 text-[11px] text-ink-3">
                  <Spinner className="h-3 w-3" /> Logo 生成中…
                </p>
              ) : null}
              {draft.logoError ? <p className="text-[11px] text-danger">{draft.logoError}</p> : null}
              {imagePartials.logo || logoUrl ? (
                <button
                  type="button"
                  className="block overflow-hidden rounded-lg border border-line"
                  onClick={() =>
                    viewer.open(
                      [
                        {
                          id: 'growth-logo',
                          src: logoUrl ?? imagePartials.logo ?? '',
                          alt: '账号 logo',
                          title: draft.account?.displayName,
                        },
                      ],
                      0,
                    )
                  }
                >
                  <img src={logoUrl ?? imagePartials.logo} alt="账号 logo" className="h-28 w-28 object-cover" />
                </button>
              ) : null}
            </div>
          )}
        </WorkflowInspectorSection>
      ) : null}

      {nodeId === 'research' ? (
        <>
          <WorkflowInspectorSection title="添加对标爆款">
            <div className="space-y-2.5">
              <Field label="爆款正文" htmlFor="growth-ref-text" hint="手动粘贴对标帖子的正文、标题或要点">
                <Textarea
                  id="growth-ref-text"
                  value={refText}
                  onChange={(event) => setRefText(event.target.value)}
                  placeholder="粘贴一条爆款帖子的正文"
                  disabled={busy || !canRunNode('research', draft)}
                  rows={4}
                />
              </Field>
              <div className="grid grid-cols-2 gap-2">
                <Field label="链接（可选）" htmlFor="growth-ref-url">
                  <Input
                    id="growth-ref-url"
                    value={refUrl}
                    onChange={(event) => setRefUrl(event.target.value)}
                    placeholder="https://..."
                    disabled={busy || !canRunNode('research', draft)}
                  />
                </Field>
                <Field label="备注（可选）" htmlFor="growth-ref-note">
                  <Input
                    id="growth-ref-note"
                    value={refNote}
                    onChange={(event) => setRefNote(event.target.value)}
                    placeholder="互动量、选题原因"
                    disabled={busy || !canRunNode('research', draft)}
                  />
                </Field>
              </div>
              <Button
                size="sm"
                variant="secondary"
                disabled={busy || !canRunNode('research', draft) || !refText.trim()}
                leftIcon={<Plus className="h-3.5 w-3.5" />}
                onClick={submitReference}
              >
                添加对标
              </Button>
              {!canRunNode('research', draft) ? (
                <p className="text-[11px] text-ink-3">先在「细分领域」和「账号包装」完成确认。</p>
              ) : !refText.trim() ? (
                <p className="text-[11px] text-ink-3">先填写「爆款正文」才能添加对标；链接和备注只是辅助信息。</p>
              ) : null}
            </div>
          </WorkflowInspectorSection>

          {draft.references.length > 0 ? (
            <WorkflowInspectorSection title="对标列表" meta={`${draft.references.length} 条`}>
              <div className="space-y-2.5">
                {draft.references.map((reference, index) => (
                  <div key={reference.id} className="rounded-lg border border-line bg-bg/50 p-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-[11px] font-medium text-ink">对标 {index + 1}</p>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-6 w-6 px-0 text-danger"
                        aria-label="删除对标"
                        disabled={busy}
                        onClick={() => onRemoveReference(reference.id)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                    <p className="mt-1 line-clamp-3 whitespace-pre-wrap text-[11px] leading-5 text-ink-3">
                      {reference.text}
                    </p>
                    {reference.url ? <p className="mt-1 truncate text-[10px] text-info">{reference.url}</p> : null}
                    {reference.analysis ? (
                      <div className="mt-2 space-y-1 border-t border-line/60 pt-2 text-[11px] leading-5 text-ink-2">
                        <p>钩子：{reference.analysis.hook}</p>
                        <p>痛点：{reference.analysis.painPoint}</p>
                        <p>结构：{reference.analysis.structure.join(' → ')}</p>
                        <p>CTA：{reference.analysis.cta}</p>
                      </div>
                    ) : (
                      <Badge tone="muted" className="mt-2">
                        待拆解
                      </Badge>
                    )}
                  </div>
                ))}
              </div>
            </WorkflowInspectorSection>
          ) : null}

          <WorkflowInspectorSection title="拆解与共性">
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                variant="primary"
                disabled={busy || !canRunNode('research', draft) || draft.references.length === 0}
                loading={generating}
                onClick={onRunResearch}
              >
                拆解并汇总共性
              </Button>
              <Button
                size="sm"
                variant="secondary"
                disabled={busy || !isResearchFresh(draft) || isResearchConfirmed(draft)}
                onClick={onConfirmResearch}
              >
                {isResearchConfirmed(draft) ? '已确认对标' : '确认对标拆解'}
              </Button>
            </div>
            {canRunNode('research', draft) && draft.references.length === 0 ? (
              <p className="mt-2 text-[11px] text-ink-3">添加至少一条对标后，才能拆解并汇总共性。</p>
            ) : null}
            {isResearchFresh(draft) && !isResearchConfirmed(draft) ? (
              <p className="mt-2 text-[11px] text-ink-3">拆解完成后点「确认对标拆解」进入下一步。</p>
            ) : null}
            {draft.researchSummary.length > 0 ? (
              <ul className="mt-3 space-y-1.5 text-[11px] leading-5 text-ink-2">
                {draft.researchSummary.map((item) => (
                  <li key={item} className="flex gap-1.5">
                    <span className="text-ink-3">·</span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            ) : null}
          </WorkflowInspectorSection>
        </>
      ) : null}

      {nodeId === 'remix' ? (
        <>
          <WorkflowInspectorSection title="生成文案">
            <div className="space-y-3">
              <Field label="生成条数" htmlFor="growth-post-count" hint="默认一周 7 条，可调 1–30">
                <Input
                  id="growth-post-count"
                  type="number"
                  min={1}
                  max={30}
                  value={draft.postCount}
                  onChange={(event) => onSetPostCount(Number(event.target.value))}
                  disabled={busy}
                />
              </Field>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  variant="primary"
                  disabled={busy || !canRunNode('remix', draft)}
                  loading={generating}
                  onClick={onGeneratePosts}
                >
                  {draft.posts.length > 0 ? '重新生成文案' : '批量生成文案'}
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={busy || !isPostsFresh(draft) || isContentConfirmed(draft)}
                  onClick={onConfirmContent}
                >
                  {isContentConfirmed(draft) ? '已确认文案' : '确认文案'}
                </Button>
              </div>
              {!canRunNode('remix', draft) ? (
                <p className="text-[11px] text-ink-3">先确认对标拆解结果，再生成文案。</p>
              ) : null}
              {draft.posts.length > 0 && !isPostsFresh(draft) ? (
                <p className="text-[11px] text-warn">上游已变化，当前文案已过期，请重新生成。</p>
              ) : null}
            </div>
          </WorkflowInspectorSection>

          {draft.posts.map((post, index) => (
            <WorkflowInspectorSection
              key={post.id}
              title={`帖子 ${index + 1}`}
              action={
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-6 px-1 text-[10px] text-danger"
                  disabled={busy}
                  onClick={() => onRemovePost(post.id)}
                >
                  删除
                </Button>
              }
            >
              <div className="space-y-2.5">
                <Field label="钩子" htmlFor={`growth-post-hook-${post.id}`}>
                  <Input
                    id={`growth-post-hook-${post.id}`}
                    value={post.hook}
                    onChange={(event) => onUpdatePost(post.id, { hook: event.target.value })}
                    disabled={busy}
                  />
                </Field>
                <Field label="正文" htmlFor={`growth-post-caption-${post.id}`}>
                  <Textarea
                    id={`growth-post-caption-${post.id}`}
                    value={post.caption}
                    onChange={(event) => onUpdatePost(post.id, { caption: event.target.value })}
                    disabled={busy}
                    rows={5}
                  />
                </Field>
                <Field label="标签（逗号分隔）" htmlFor={`growth-post-tags-${post.id}`}>
                  <Input
                    id={`growth-post-tags-${post.id}`}
                    value={post.tags.join(', ')}
                    onChange={(event) =>
                      onUpdatePost(post.id, {
                        tags: event.target.value
                          .split(/[,，]/)
                          .map((tag) => tag.replace(/^#+/, '').trim())
                          .filter(Boolean),
                      })
                    }
                    disabled={busy}
                  />
                </Field>
                <Field label="CTA" htmlFor={`growth-post-cta-${post.id}`}>
                  <Input
                    id={`growth-post-cta-${post.id}`}
                    value={post.cta}
                    onChange={(event) => onUpdatePost(post.id, { cta: event.target.value })}
                    disabled={busy}
                  />
                </Field>
                <Field
                  label="图上主标题"
                  htmlFor={`growth-post-image-title-${post.id}`}
                  hint="配图顶部的大标题，读者第一眼看到"
                >
                  <Input
                    id={`growth-post-image-title-${post.id}`}
                    value={post.imageTitle}
                    onChange={(event) => onUpdatePost(post.id, { imageTitle: event.target.value })}
                    disabled={busy}
                  />
                </Field>
                <Field label="图上副标题" htmlFor={`growth-post-image-subtitle-${post.id}`} hint="一句话解释核心观点">
                  <Input
                    id={`growth-post-image-subtitle-${post.id}`}
                    value={post.imageSubtitle}
                    onChange={(event) => onUpdatePost(post.id, { imageSubtitle: event.target.value })}
                    disabled={busy}
                  />
                </Field>
                <Field
                  label="图上要点"
                  htmlFor={`growth-post-image-points-${post.id}`}
                  hint="每行一条，3-5 条；图上会逐字绘制这些文字"
                >
                  <Textarea
                    id={`growth-post-image-points-${post.id}`}
                    value={post.imagePoints.join('\n')}
                    onChange={(event) =>
                      onUpdatePost(post.id, {
                        imagePoints: event.target.value.split('\n').slice(0, 5),
                      })
                    }
                    disabled={busy}
                    rows={4}
                  />
                </Field>
                <Field
                  label="画面/插画提示词"
                  htmlFor={`growth-post-prompt-${post.id}`}
                  hint="只描述主体、场景、构图、配色、光影和质感；图上文字由上面三项决定"
                >
                  <Textarea
                    id={`growth-post-prompt-${post.id}`}
                    value={post.imagePrompt}
                    onChange={(event) => onUpdatePost(post.id, { imagePrompt: event.target.value })}
                    disabled={busy}
                    rows={3}
                  />
                </Field>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() =>
                    onCopy(`${post.hook}\n\n${post.caption}\n\n${post.tags.map((tag) => `#${tag}`).join(' ')}`)
                  }
                >
                  复制文案
                </Button>
              </div>
            </WorkflowInspectorSection>
          ))}
        </>
      ) : null}

      {nodeId === 'visual' ? (
        <WorkflowInspectorSection title="帖子配图">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                variant="primary"
                disabled={
                  busy ||
                  !isContentConfirmed(draft) ||
                  draft.posts.some((post) => !post.imageTitle.trim() || !post.imagePrompt.trim())
                }
                loading={draft.posts.some((post) => post.imageStatus === 'generating')}
                leftIcon={<ImagePlus className="h-3.5 w-3.5" />}
                onClick={onGenerateAllImages}
              >
                一键生成全部
              </Button>
              {draft.posts.some((post) => post.imageStatus === 'generating') ? (
                <Button
                  size="sm"
                  variant="ghost"
                  className="text-danger"
                  leftIcon={<Square className="h-3.5 w-3.5" />}
                  onClick={onStop}
                >
                  停止
                </Button>
              ) : null}
            </div>
            {!isContentConfirmed(draft) ? <p className="text-[11px] text-ink-3">先确认文案，再生成配图。</p> : null}
            {isContentConfirmed(draft) &&
            draft.posts.some((post) => !post.imageTitle.trim() || !post.imagePrompt.trim()) ? (
              <p className="text-[11px] text-warn">有帖子缺少图上主标题或画面提示词，补充后再生成。</p>
            ) : null}
            <div className="space-y-3">
              {draft.posts.map((post, index) => {
                const url = postImages[post.id] ?? imagePartials[post.id] ?? null
                const isGenerating = post.imageStatus === 'generating'
                const checkEval = evaluateGrowthImageCheck(post.imageCheck)
                return (
                  <div key={post.id} className="rounded-lg border border-line bg-bg/50 p-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-[11px] font-medium text-ink">
                        {index + 1}. {post.hook || '未命名帖子'}
                      </p>
                      <Badge
                        tone={
                          post.imageStatus === 'done' ? 'success' : post.imageStatus === 'error' ? 'danger' : 'muted'
                        }
                      >
                        {post.imageStatus === 'done'
                          ? '已生成'
                          : post.imageStatus === 'error'
                            ? '失败'
                            : isGenerating
                              ? '生成中'
                              : '待生成'}
                      </Badge>
                    </div>
                    <div className="mt-1.5 space-y-0.5 rounded-md border border-line/60 bg-panel/40 p-1.5 text-[10px] leading-4 text-ink-3">
                      <p className="truncate text-ink-2">
                        图上：{post.imageTitle || '未设置主标题'}
                        {post.imageSubtitle ? ` · ${post.imageSubtitle}` : ''}
                      </p>
                      {post.imagePoints.some((point) => point.trim()) ? (
                        <p className="line-clamp-2">
                          {post.imagePoints
                            .map((point) => point.trim())
                            .filter(Boolean)
                            .map((point, pointIndex) => `${pointIndex + 1}. ${point}`)
                            .join('  ')}
                        </p>
                      ) : null}
                    </div>
                    {url ? (
                      <button
                        type="button"
                        className="mt-2 block w-full overflow-hidden rounded-lg border border-line"
                        onClick={() =>
                          viewer.open([{ id: post.id, src: url, alt: post.hook, title: post.hook.slice(0, 40) }], 0)
                        }
                      >
                        <img src={url} alt={post.hook} className="aspect-square w-full object-cover" />
                      </button>
                    ) : (
                      <div className="mt-2 grid aspect-square w-full place-items-center rounded-lg border border-dashed border-line text-[11px] text-ink-3">
                        尚无配图
                      </div>
                    )}
                    {post.imageError ? <p className="mt-1.5 text-[11px] text-danger">{post.imageError}</p> : null}
                    {post.imageStatus === 'done' ? (
                      <p
                        className={`mt-1.5 text-[10px] leading-4 ${
                          checkEval.status === 'passed'
                            ? 'text-success'
                            : checkEval.status === 'needs_check'
                              ? 'text-warn'
                              : 'text-ink-3'
                        }`}
                      >
                        {checkEval.summary}
                        {checkEval.status === 'needs_check' && post.imageCheck && post.imageCheck.missing.length > 0
                          ? `：${post.imageCheck.missing.slice(0, 2).join('；')}`
                          : ''}
                      </p>
                    ) : null}
                    <div className="mt-2 flex items-center gap-2">
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={
                          isGenerating ||
                          !post.imagePrompt.trim() ||
                          !post.imageTitle.trim() ||
                          !isContentConfirmed(draft)
                        }
                        onClick={() => onGeneratePostImage(post.id)}
                      >
                        {post.imageStatus === 'done' ? '重新生成' : '生成配图'}
                      </Button>
                      {isGenerating ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-danger"
                          leftIcon={<Square className="h-3.5 w-3.5" />}
                          onClick={onStop}
                        >
                          停止
                        </Button>
                      ) : null}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        </WorkflowInspectorSection>
      ) : null}

      {nodeId === 'schedule' ? (
        <WorkflowInspectorSection title="排期与导出">
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <Field label="起始日期" htmlFor="growth-start-date">
                <Input
                  id="growth-start-date"
                  type="date"
                  value={draft.startDate}
                  onChange={(event) => onSetStartDate(event.target.value)}
                  disabled={busy}
                />
              </Field>
              <Field label="每天条数" htmlFor="growth-per-day">
                <Select
                  id="growth-per-day"
                  value={perDay}
                  onChange={(event) => setPerDay(Number(event.target.value) === 2 ? 2 : 1)}
                  disabled={busy}
                  className="h-9 text-xs"
                >
                  <option value={1}>每天 1 条</option>
                  <option value={2}>每天 2 条</option>
                </Select>
              </Field>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                variant="secondary"
                disabled={busy || draft.posts.length === 0 || !isContentConfirmed(draft)}
                onClick={() => onBuildSchedule(perDay)}
              >
                {draft.schedule.length > 0 ? '重新排期' : '生成排期'}
              </Button>
              <Button size="sm" variant="ghost" disabled={draft.posts.length === 0} onClick={onPreview}>
                预览
              </Button>
              <Button
                size="sm"
                variant="primary"
                disabled={busy || !isContentConfirmed(draft) || draft.posts.length === 0}
                leftIcon={<Download className="h-3.5 w-3.5" />}
                onClick={onExport}
              >
                导出 ZIP
              </Button>
            </div>
            {!isContentConfirmed(draft) ? <p className="text-[11px] text-ink-3">先确认文案再生成排期和导出。</p> : null}
            {rows.length > 0 ? (
              <div className="space-y-2">
                {rows.map((row) => (
                  <div key={row.postId} className="rounded-lg border border-line bg-bg/50 p-2.5">
                    <div className="flex items-center gap-2">
                      <Input
                        type="number"
                        min={1}
                        max={30}
                        value={row.day}
                        aria-label="第几天"
                        className="h-7 w-14 text-xs"
                        onChange={(event) => onUpdateScheduleItem(row.postId, { day: Number(event.target.value) })}
                      />
                      <span className="text-[11px] text-ink-3">天</span>
                      <Input
                        type="time"
                        value={row.time}
                        aria-label="发布时间"
                        className="h-7 w-24 text-xs"
                        onChange={(event) => onUpdateScheduleItem(row.postId, { time: event.target.value })}
                      />
                      <span className="ml-auto text-[10px] text-ink-3">{row.date}</span>
                    </div>
                    <p className="mt-1.5 truncate text-[11px] text-ink-2">{row.post?.hook}</p>
                  </div>
                ))}
              </div>
            ) : null}
            <p className="text-[10px] leading-4 text-ink-3">
              导出包含配图、逐条文案、排期 CSV 和 result.md/json；发布需要手动到 Instagram 完成。
            </p>
          </div>
        </WorkflowInspectorSection>
      ) : null}

      {nodeId === 'engage' ? (
        <WorkflowInspectorSection title="运营维护">
          <div className="space-y-3">
            <Button
              size="sm"
              variant="primary"
              disabled={busy || !isContentConfirmed(draft)}
              loading={generating}
              onClick={onGenerateMaintenance}
            >
              {draft.maintenance ? '重新生成维护方案' : '生成维护方案'}
            </Button>
            {!isContentConfirmed(draft) ? (
              <p className="text-[11px] text-ink-3">确认文案后再生成回复模板和维护清单。</p>
            ) : null}
            {draft.maintenance ? (
              <>
                {!isMaintenanceFresh(draft) ? (
                  <p className="text-[11px] text-warn">内容已变化，维护方案已过期。</p>
                ) : null}
                <div className="space-y-2">
                  {draft.maintenance.replies.map((reply) => (
                    <div
                      key={reply.scenario}
                      className="rounded-lg border border-line bg-bg/50 p-2.5 text-[11px] leading-5"
                    >
                      <p className="font-medium text-ink">{reply.scenario}</p>
                      <p className="mt-1 text-ink-2">{reply.reply}</p>
                    </div>
                  ))}
                </div>
                <ul className="space-y-1 text-[11px] leading-5 text-ink-2">
                  {draft.maintenance.checklist.map((item) => (
                    <li key={item}>· {item}</li>
                  ))}
                </ul>
              </>
            ) : null}
          </div>
        </WorkflowInspectorSection>
      ) : null}

      {nodeId === 'monetize' ? (
        <WorkflowInspectorSection title="变现设置">
          <div className="space-y-3">
            <Button
              size="sm"
              variant="primary"
              disabled={busy || !isNicheConfirmed(draft)}
              loading={generating}
              onClick={onGenerateMonetization}
            >
              {draft.monetization ? '重新生成变现方案' : '生成变现方案'}
            </Button>
            {draft.monetization ? (
              <div className="space-y-2">
                {!isMonetizationFresh(draft) ? (
                  <p className="text-[11px] text-warn">定位已变化，变现方案已过期。</p>
                ) : null}
                {GROWTH_MONETIZATION_KINDS.map((kind) => {
                  const option = draft.monetization?.options.find((item) => item.kind === kind)
                  if (!option) return null
                  const selected = draft.monetization?.selectedKind === kind
                  return (
                    <button
                      key={kind}
                      type="button"
                      onClick={() => onSelectMonetizationKind(kind)}
                      className={`w-full rounded-lg border p-2.5 text-left transition-colors ${
                        selected ? 'border-accent/50 bg-accent-soft/50' : 'border-line bg-bg/50 hover:border-ink-3/40'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-medium text-ink">{growthKindLabel(kind)}</span>
                        {selected ? <Badge tone="accent">已选</Badge> : null}
                      </div>
                      <p className="mt-1 text-[11px] text-ink-2">{option.title}</p>
                      <p className="mt-1 text-[10px] leading-4 text-ink-3">第一步：{option.firstStep}</p>
                      {option.notes ? <p className="mt-1 text-[10px] leading-4 text-ink-3">{option.notes}</p> : null}
                    </button>
                  )
                })}
              </div>
            ) : null}
          </div>
        </WorkflowInspectorSection>
      ) : null}

      <WorkflowInspectorSection title="当前状态" collapsible defaultOpen={false}>
        <DetailList fields={details} />
      </WorkflowInspectorSection>
    </div>
  )
}
