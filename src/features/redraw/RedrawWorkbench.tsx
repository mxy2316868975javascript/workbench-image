import {
  ClipboardList,
  Download,
  ImagePlus,
  Info,
  Link2,
  Package,
  Palette,
  Play,
  RefreshCw,
  RotateCcw,
  ScanText,
  ShieldCheck,
  Sparkles,
  Square,
  Type,
  Upload,
  UserRound,
  X,
} from 'lucide-react'
import { type ReactNode, useEffect, useMemo, useState } from 'react'
import { useImageViewer } from '@/components/image-viewer'
import { Badge, Button, Field, Input, Select, Spinner, Textarea } from '@/components/ui'
import { resolveCompanionPermission } from '@/lib/characters'
import { copyText } from '@/lib/clipboard'
import { cn } from '@/lib/cn'
import { formatShortDateTime } from '@/lib/date-time'
import { platformLabel } from '@/lib/link/types'
import {
  fallbackPanelBrief,
  findFingerGestureConflicts,
  findFingerGestureWords,
  isLegacyPanelBrief,
  isLimbLimitedCharacter,
  type PanelFieldIssue,
  scorePanelBrief,
  validatePanelBriefs,
} from '@/lib/redraw/briefs'
import { characterPromptOf, promptForPanel, sourceImageIndexOf } from '@/lib/redraw/draft'
import { PUBLISH_PLATFORMS, platformPublishText, platformSpec } from '@/lib/redraw/publish'
import {
  evaluateBriefsStaleness,
  evaluateCoverStaleness,
  evaluatePanelStaleness,
  evaluatePublishStaleness,
} from '@/lib/redraw/snapshots'
import { deriveSeriesTags, TAG_TIER_LABELS, TAG_TIER_ORDER } from '@/lib/redraw/tags'
import {
  type CharacterMode,
  coverTitleLineCount,
  REDRAW_CANVAS,
  REDRAW_COVER,
  REDRAW_GAP,
  REDRAW_PANEL,
  REDRAW_TITLE,
  validateCoverTitle,
} from '@/lib/redraw/template'
import { deriveRedrawTimeline } from '@/lib/redraw/timeline'
import { PanelBriefEditor } from './PanelBriefEditor'
import { PanelPromptPreview } from './PanelPromptPreview'
import { RedrawHistoryDrawer } from './RedrawHistoryDrawer'
import { RedrawTimeline } from './RedrawTimeline'
import { SeriesPlanEditor } from './SeriesPlanEditor'
import { useRedrawWorkflow } from './useRedrawWorkflow'
import './redraw.css'

const MODES: Array<{ id: CharacterMode; label: string; icon: typeof UserRound }> = [
  { id: 'card', label: '角色卡', icon: UserRound },
  { id: 'upload', label: '上传参考图', icon: Upload },
  { id: 'text', label: '文字描述', icon: Type },
]

function SectionCard({
  id,
  step,
  title,
  icon,
  badge,
  actions,
  children,
}: {
  id?: string
  step: string
  title: string
  icon: ReactNode
  badge?: ReactNode
  actions?: ReactNode
  children: ReactNode
}) {
  return (
    <section id={id} className="rdx-card">
      <header className="rdx-card-head">
        <span className="rdx-step">{step}</span>
        <span className="rdx-card-icon" aria-hidden="true">
          {icon}
        </span>
        <h2 className="rdx-card-title">{title}</h2>
        {badge ? <div className="rdx-card-badge">{badge}</div> : null}
        {actions ? <div className="rdx-card-actions">{actions}</div> : null}
      </header>
      <div className="rdx-card-body">{children}</div>
    </section>
  )
}

function PublishCard() {
  const s = useRedrawWorkflow()
  const viewer = useImageViewer()
  const [copied, setCopied] = useState<string | null>(null)
  const [tagInput, setTagInput] = useState('')
  const [seriesInput, setSeriesInput] = useState('')

  useEffect(() => {
    if (!copied) return
    const timer = window.setTimeout(() => setCopied(null), 1500)
    return () => window.clearTimeout(timer)
  }, [copied])

  async function copyToClipboard(id: string, text: string) {
    const ok = await copyText(text)
    if (ok) setCopied(id)
  }

  const publish = s.draft.publish
  const active = publish?.activePlatform ?? 'xhs'
  const spec = platformSpec(active)
  const copy = publish?.platforms[active]
  const cover = s.cover
  const coverPlan = publish?.cover
  const coverGenerating = cover.status === 'generating'
  const coverReady = Boolean(cover.composed)
  const derivedSeries = deriveSeriesTags(s.draft.copy, s.draft.source)
  const seriesValue = publish?.seriesTag?.[spec.language] || derivedSeries[spec.language]
  const questionText = s.draft.question.trim()
  const publishStale = evaluatePublishStaleness(s.draft)
  const coverStale = cover.panel
    ? evaluateCoverStaleness(s.draft, s.characterRefs.length)
    : { stale: false, messages: [] }
  const coverGestureWords =
    coverPlan && isLimbLimitedCharacter(characterPromptOf(s.draft))
      ? findFingerGestureWords(`${coverPlan.action} ${coverPlan.gesture}`)
      : []

  useEffect(() => {
    setSeriesInput(seriesValue)
  }, [seriesValue])

  return (
    <SectionCard
      id="rdx-step-publish"
      step="05"
      title="发布文案"
      icon={<ClipboardList className="h-4 w-4" />}
      badge={
        <Badge tone={publish ? 'success' : s.publishBusy ? 'info' : 'muted'}>
          {publish ? '9 平台' : s.publishBusy ? '生成中' : '待生成'}
        </Badge>
      }
      actions={
        <div className="rdx-actions-row">
          <Button
            size="sm"
            variant="secondary"
            loading={s.tagBusy}
            disabled={s.draft.copy.length === 0 || s.publishBusy}
            onClick={() => void s.optimizeTags()}
            leftIcon={<Sparkles className="h-3.5 w-3.5" />}
          >
            优化全部标签
          </Button>
          <Button
            size="sm"
            variant="secondary"
            loading={s.publishBusy}
            disabled={s.draft.copy.length === 0 || s.tagBusy}
            onClick={() => void s.regeneratePublish()}
            leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
          >
            重新生成全部平台
          </Button>
        </div>
      }
    >
      {!publish ? (
        <p className="rdx-empty">
          解析完成后会自动生成 9 个平台的标题、正文、话题标签和封面方案；也可以点右上角「重新生成全部平台」。
        </p>
      ) : (
        <>
          <div className="rdx-platform-tabs" role="tablist" aria-label="发布平台">
            {PUBLISH_PLATFORMS.map((item) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={item.id === active}
                className={cn('rdx-platform-tab', item.id === active && 'rdx-platform-tab-active')}
                onClick={() => s.setActivePlatform(item.id)}
              >
                {item.label}
                <span>{item.language === 'en' ? 'EN' : '中文'}</span>
              </button>
            ))}
          </div>

          {publishStale.stale ? (
            <div className="rdx-stale-hint" role="status">
              <span className="rdx-stale-badge">待确认</span>
              <span>文案或分镜已更新，9 平台发布文案/封面方案可能已过期，可点右上角「重新生成全部平台」。</span>
            </div>
          ) : null}

          {copy ? (
            <div className="rdx-publish-grid">
              <div className="rdx-publish-col">
                <div className="rdx-publish-row">
                  <span className="rdx-publish-label">主标题</span>
                  <span className={cn('rdx-count', copy.primaryTitle.length > spec.titleMax && 'rdx-count-over')}>
                    {copy.primaryTitle.length}/{spec.titleMax}
                  </span>
                </div>
                <Input
                  value={copy.primaryTitle}
                  aria-label={`${spec.label}主标题`}
                  onChange={(event) => s.updatePlatformCopy(active, { primaryTitle: event.target.value })}
                />
                <p className="rdx-hint">{spec.hint}</p>
                <div className="rdx-actions-row">
                  <Button size="sm" variant="ghost" onClick={() => void copyToClipboard('title', copy.primaryTitle)}>
                    {copied === 'title' ? '已复制标题' : '复制标题'}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    loading={s.publishBusy}
                    onClick={() => void s.regeneratePublish(active)}
                    leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
                  >
                    重写当前平台
                  </Button>
                </div>
                <div className="rdx-title-cands">
                  {copy.titles.map((title, index) => (
                    <button
                      key={`${title.type}-${title.text}`}
                      type="button"
                      className={cn('rdx-title-cand', copy.primaryTitle === title.text && 'rdx-title-cand-active')}
                      onClick={() => s.chooseTitle(active, index)}
                    >
                      <span className="rdx-title-text">{title.text}</span>
                      <span className="rdx-title-meta">
                        <Badge tone="muted">{title.type}</Badge>
                        <b>{title.score}</b>
                      </span>
                      {title.reason ? <span className="rdx-title-reason">{title.reason}</span> : null}
                    </button>
                  ))}
                </div>
              </div>

              <div className="rdx-publish-col">
                <div className="rdx-publish-row">
                  <span className="rdx-publish-label">正文</span>
                  <span className={cn('rdx-count', copy.body.length > spec.bodyMax && 'rdx-count-over')}>
                    {copy.body.length}/{spec.bodyMax}
                  </span>
                </div>
                <Textarea
                  rows={5}
                  value={copy.body}
                  aria-label={`${spec.label}正文`}
                  onChange={(event) => s.updatePlatformCopy(active, { body: event.target.value })}
                />
                <div className="rdx-publish-row rdx-tag-head">
                  <span className="rdx-publish-label">话题标签</span>
                  <div className="rdx-tag-head-actions">
                    <span className={cn('rdx-count', copy.tags.length !== spec.tagMax && 'rdx-count-over')}>
                      {copy.tags.length}/{spec.tagMax}
                      {copy.tags.length < spec.tagMin
                        ? ` · 还差 ${spec.tagMin - copy.tags.length} 个`
                        : copy.tags.length > spec.tagMax
                          ? ` · 超出 ${copy.tags.length - spec.tagMax} 个，建议优化`
                          : ' · 核心1 + 方法1 + 系列1'}
                    </span>
                    <Button
                      size="sm"
                      variant="ghost"
                      loading={s.tagBusy}
                      disabled={s.publishBusy}
                      onClick={() => void s.optimizeTags(active)}
                      leftIcon={<Sparkles className="h-3.5 w-3.5" />}
                    >
                      优化当前平台标签
                    </Button>
                  </div>
                </div>
                <div className="rdx-series-row">
                  <span className="rdx-publish-label">系列标签（{spec.language === 'en' ? 'English' : '中文'}）</span>
                  <Input
                    value={seriesInput}
                    aria-label={`${spec.language === 'en' ? 'English' : '中文'}系列标签`}
                    placeholder={spec.language === 'en' ? '#psychologytruths' : '#心理学上有一个真相'}
                    onChange={(event) => setSeriesInput(event.target.value)}
                    onBlur={(event) => {
                      const next = event.currentTarget.value
                      if (next.trim() && next !== seriesValue) s.updateSeriesTag(spec.language, next)
                    }}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') event.currentTarget.blur()
                    }}
                  />
                  <span className="rdx-hint">
                    修改后同步到全部{spec.language === 'en' ? '英文' : '中文'}平台；系列标签占 3 个名额中的 1
                    个，不可移除，只会被替换。
                  </span>
                </div>
                {copy.tagItems && copy.tagItems.length > 0 ? (
                  <div className="rdx-tag-groups">
                    {TAG_TIER_ORDER.map((tier) => {
                      const group = (copy.tagItems ?? []).filter((item) => item.tier === tier)
                      if (group.length === 0) return null
                      return (
                        <div key={tier} className="rdx-tag-group">
                          <div className="rdx-tag-group-head">
                            <b>{TAG_TIER_LABELS[tier]}</b>
                            <span>{group.length}</span>
                          </div>
                          <div className="rdx-tag-items">
                            {group.map((item) => (
                              <div key={item.tag} className="rdx-tag-item">
                                <span className="rdx-tag">
                                  {item.tag}
                                  {item.tier !== 'series' ? (
                                    <button
                                      type="button"
                                      aria-label={`移除 ${item.tag}`}
                                      onClick={() => s.removeTag(active, item.tag)}
                                    >
                                      <X className="h-3 w-3" />
                                    </button>
                                  ) : null}
                                </span>
                                {item.fromSource ? <Badge tone="muted">原笔记</Badge> : null}
                                <span className="rdx-tag-reason">{item.reason}</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                ) : (
                  <>
                    <div className="rdx-tag-list">
                      {copy.tags.map((tag) => (
                        <span key={tag} className="rdx-tag">
                          {tag}
                          {tag === seriesValue ? null : (
                            <button type="button" aria-label={`移除 ${tag}`} onClick={() => s.removeTag(active, tag)}>
                              <X className="h-3 w-3" />
                            </button>
                          )}
                        </span>
                      ))}
                    </div>
                    <p className="rdx-tag-legacy-hint">
                      旧标签暂无分层与理由，点「优化当前平台标签」可按解析内容重新提炼。
                    </p>
                  </>
                )}
                <div className="rdx-tag-input-row">
                  <Input
                    value={tagInput}
                    placeholder="新增标签，如 #情绪管理"
                    aria-label="新增标签"
                    onChange={(event) => setTagInput(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        s.addTag(active, tagInput)
                        setTagInput('')
                      }
                    }}
                  />
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={copy.tags.length >= spec.tagMax}
                    onClick={() => {
                      s.addTag(active, tagInput)
                      setTagInput('')
                    }}
                  >
                    {copy.tags.length >= spec.tagMax ? '已满 3 个' : '添加'}
                  </Button>
                </div>
                <div className="rdx-actions-row">
                  <Button size="sm" variant="ghost" onClick={() => void copyToClipboard('body', copy.body)}>
                    {copied === 'body' ? '已复制正文' : '复制正文'}
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => void copyToClipboard('tags', copy.tags.join(' '))}>
                    {copied === 'tags' ? '已复制标签' : `复制标签（${copy.tags.length} 个）`}
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => void copyToClipboard('all', platformPublishText(copy))}
                  >
                    {copied === 'all' ? '已复制发布文案' : '复制标题+正文+标签'}
                  </Button>
                </div>
              </div>
            </div>
          ) : (
            <p className="rdx-empty">这个平台还没有文案，点「重写当前平台」生成。</p>
          )}

          {coverPlan ? (
            <div className="rdx-cover-block">
              {coverGestureWords.length > 0 || coverStale.stale ? (
                <div className="rdx-brief-warning" role="status">
                  <div>
                    {coverGestureWords.length > 0 ? (
                      <b>封面方案含依赖手指的手势（{coverGestureWords.join('、')}），不适合当前形象</b>
                    ) : null}
                    {coverStale.stale ? <span>封面已过期：{coverStale.messages.join('、')}，请重做封面。</span> : null}
                  </div>
                  {coverGestureWords.length > 0 ? (
                    <Button
                      size="sm"
                      variant="secondary"
                      loading={coverGenerating}
                      onClick={() => void s.adaptCoverAndRegenerate()}
                    >
                      适配形象并重做封面
                    </Button>
                  ) : null}
                </div>
              ) : null}
              <div className="rdx-cover-head">
                <div>
                  <b>封面方案（额外 1 张 · 1080×1408 · {REDRAW_COVER.title.fontSize}px 大标题）</b>
                  <p className="rdx-hint">
                    标题会画进封面；表情 / 动作 / 手势 / 场景 / 光影 / 层次 / 造型用于封面主视觉，改后请重做封面。
                  </p>
                </div>
                <div className="rdx-actions-row">
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => void copyToClipboard('cover', JSON.stringify(coverPlan, null, 2))}
                  >
                    {copied === 'cover' ? '已复制方案' : '复制封面方案'}
                  </Button>
                  {cover.panel ? (
                    <Button size="sm" variant="ghost" onClick={() => void s.composeCover()}>
                      重新合成封面
                    </Button>
                  ) : null}
                  {coverReady ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      loading={cover.audit?.status === 'running'}
                      onClick={() => void s.runCoverQa()}
                      leftIcon={<ScanText className="h-3.5 w-3.5" />}
                    >
                      运行封面质检
                    </Button>
                  ) : null}
                  <Button
                    size="sm"
                    variant="primary"
                    loading={coverGenerating}
                    disabled={s.characterRefs.length === 0}
                    onClick={() => void s.generateCover()}
                    leftIcon={<ImagePlus className="h-3.5 w-3.5" />}
                  >
                    {coverReady ? '重做封面' : '生成封面'}
                  </Button>
                </div>
              </div>
              {cover.audit?.status === 'error' ? (
                <div className="rdx-brief-warning" role="status">
                  <div>封面画面质检失败：{cover.audit.error ?? '未知错误'}</div>
                </div>
              ) : null}
              {cover.audit?.status === 'done' && cover.audit.result && !cover.audit.result.passed ? (
                <div className="rdx-brief-warning" role="status">
                  <div>
                    <b>封面画面质检发现问题：</b>
                    <span>
                      {[
                        ...cover.audit.result.missing,
                        ...cover.audit.result.detailIssues,
                        ...cover.audit.result.richnessIssues,
                        ...cover.audit.result.seriesIssues,
                        ...cover.audit.result.expressivenessIssues,
                        ...cover.audit.result.characterChangeIssues,
                        ...cover.audit.result.companionIssues,
                        ...cover.audit.result.sceneDepthIssues,
                      ].join('；') || '画面细节不足'}
                    </span>
                    {cover.audit.result.suggestion ? (
                      <span className="rdx-hint"> 建议：{cover.audit.result.suggestion}</span>
                    ) : null}
                  </div>
                  <Button
                    size="sm"
                    variant="secondary"
                    loading={coverGenerating}
                    onClick={() => void s.generateCover()}
                  >
                    按问题重做封面
                  </Button>
                </div>
              ) : null}
              <div className="rdx-cover-body">
                <div className="rdx-cover-preview">
                  {coverReady && cover.composed ? (
                    <button
                      type="button"
                      className="rdx-cover-thumb"
                      aria-label="查看封面"
                      onClick={() =>
                        viewer.open(
                          [
                            {
                              id: 'redraw-cover',
                              src: cover.composed as string,
                              alt: '封面',
                              title: '封面',
                            },
                          ],
                          0,
                          { allowDownload: true },
                        )
                      }
                    >
                      <img src={cover.composed} alt="封面预览" />
                    </button>
                  ) : (
                    <span className="rdx-cover-placeholder">
                      {coverGenerating ? '生成中…' : cover.panel ? '待合成' : '未生成'}
                    </span>
                  )}
                  {cover.qa ? (
                    <Badge tone={cover.qa.issues.length === 0 ? 'success' : 'danger'}>
                      {cover.qa.issues.length === 0 ? '封面 QA 通过' : '封面 QA 异常'}
                    </Badge>
                  ) : null}
                  {cover.error ? <p className="rdx-gen-error">{cover.error}</p> : null}
                </div>
                <div className="rdx-cover-fields">
                  {questionText ? (
                    <Field label={`封面标题（锁定为输入问题 · 最多 ${REDRAW_COVER.title.maxLines} 行）`}>
                      <Input value={coverPlan.title} readOnly disabled />
                    </Field>
                  ) : (
                    <Field
                      label={`封面标题（${coverTitleLineCount(coverPlan.title)}/${REDRAW_COVER.title.maxLines} 行）`}
                      error={validateCoverTitle(coverPlan.title)[0]}
                    >
                      <Input
                        value={coverPlan.title}
                        onChange={(event) => s.updateCoverPlan({ title: event.target.value })}
                      />
                    </Field>
                  )}
                  <Field label="角色表情">
                    <Input
                      value={coverPlan.expression}
                      onChange={(event) => s.updateCoverPlan({ expression: event.target.value })}
                    />
                  </Field>
                  <Field label="角色动作">
                    <Input
                      value={coverPlan.action}
                      onChange={(event) => s.updateCoverPlan({ action: event.target.value })}
                    />
                  </Field>
                  <Field label="角色手势">
                    <Input
                      value={coverPlan.gesture}
                      onChange={(event) => s.updateCoverPlan({ gesture: event.target.value })}
                    />
                  </Field>
                  <Field label="道具（顿号 / 逗号分隔）">
                    <Input
                      value={coverPlan.props.join('、')}
                      onChange={(event) =>
                        s.updateCoverPlan({
                          props: event.target.value
                            .split(/[、,，]/)
                            .map((value) => value.trim())
                            .filter(Boolean),
                        })
                      }
                    />
                  </Field>
                  <Field label="构图 / 视觉焦点">
                    <Textarea
                      rows={2}
                      value={coverPlan.composition}
                      onChange={(event) => s.updateCoverPlan({ composition: event.target.value })}
                    />
                  </Field>
                  <Field label="场景与环境">
                    <Textarea
                      rows={2}
                      value={coverPlan.scene ?? ''}
                      onChange={(event) => s.updateCoverPlan({ scene: event.target.value })}
                    />
                  </Field>
                  <Field label="光影与氛围">
                    <Textarea
                      rows={2}
                      value={coverPlan.lighting ?? ''}
                      onChange={(event) => s.updateCoverPlan({ lighting: event.target.value })}
                    />
                  </Field>
                  <Field label="画面层次">
                    <Textarea
                      rows={2}
                      value={coverPlan.layers ?? ''}
                      onChange={(event) => s.updateCoverPlan({ layers: event.target.value })}
                    />
                  </Field>
                  <Field label="角色造型与状态">
                    <Textarea
                      rows={2}
                      value={coverPlan.staging ?? ''}
                      onChange={(event) => s.updateCoverPlan({ staging: event.target.value })}
                    />
                  </Field>
                  <Field label="情绪节拍与视线">
                    <Textarea
                      rows={2}
                      value={coverPlan.emotionBeat ?? ''}
                      onChange={(event) => s.updateCoverPlan({ emotionBeat: event.target.value })}
                    />
                  </Field>
                  <Field label="前景遮挡">
                    <Textarea
                      rows={2}
                      value={coverPlan.foreground ?? ''}
                      onChange={(event) => s.updateCoverPlan({ foreground: event.target.value })}
                    />
                  </Field>
                  <Field label="人物变化（至少 2 处）">
                    <Textarea
                      rows={2}
                      value={coverPlan.characterChange ?? ''}
                      onChange={(event) => s.updateCoverPlan({ characterChange: event.target.value })}
                    />
                  </Field>
                  <Field label="配角安排（无配角写“无额外配角”）">
                    <Textarea
                      rows={2}
                      value={coverPlan.companion ?? ''}
                      onChange={(event) => s.updateCoverPlan({ companion: event.target.value })}
                    />
                  </Field>
                  <Field label="点击率理由">
                    <Textarea
                      rows={2}
                      value={coverPlan.ctrReason}
                      onChange={(event) => s.updateCoverPlan({ ctrReason: event.target.value })}
                    />
                  </Field>
                </div>
              </div>
            </div>
          ) : null}
        </>
      )}
    </SectionCard>
  )
}

export function RedrawWorkbench() {
  const s = useRedrawWorkflow()
  const viewer = useImageViewer()
  const [charactersLoading, setCharactersLoading] = useState(false)
  const [previewPrompt, setPreviewPrompt] = useState<{ title: string; prompt: string } | null>(null)

  const boot = s.boot
  useEffect(() => {
    void boot()
  }, [boot])

  const source = s.draft.source
  const copy = s.draft.copy
  const selected = s.draft.selected
  const composedIndexes = useMemo(
    () => copy.map((item) => item.index).filter((index) => Boolean(s.composed[index])),
    [copy, s.composed],
  )
  const panelReadyIndexes = useMemo(
    () =>
      copy
        .map((item) => item.index)
        .filter((index) => Boolean(s.panels[index * 2]) && Boolean(s.panels[index * 2 + 1])),
    [copy, s.panels],
  )
  const failedCount = useMemo(
    () => Object.values(s.panelMeta).filter((meta) => meta.status === 'error').length,
    [s.panelMeta],
  )
  const briefConflicts = useMemo(() => {
    const prompt = characterPromptOf(s.draft)
    return isLimbLimitedCharacter(prompt) ? findFingerGestureConflicts(s.draft.briefs) : []
  }, [s.draft])
  const conflictIndexes = useMemo(
    () => [...new Set(briefConflicts.map((item) => item.index + 1))].sort((a, b) => a - b),
    [briefConflicts],
  )
  const conflictWords = useMemo(
    () => [...new Set(briefConflicts.flatMap((item) => item.words))].slice(0, 6),
    [briefConflicts],
  )
  const companionAllowed = useMemo(() => resolveCompanionPermission(characterPromptOf(s.draft)), [s.draft])
  const hasDirectorPlan = useMemo(
    () =>
      Boolean(
        s.draft.seriesPlan?.cards.some(
          (card) =>
            card.beatTop ||
            card.beatBottom ||
            card.landmark ||
            card.foreground ||
            card.emotionBeat ||
            card.storyAction ||
            card.characterChange ||
            card.companion,
        ),
      ),
    [s.draft.seriesPlan],
  )
  const briefIssues = useMemo(
    () =>
      validatePanelBriefs(s.draft.briefs, {
        enforceRichness: Boolean(s.draft.seriesPlan),
        enforceDirectorFields: hasDirectorPlan,
        companionAllowed,
        seriesPalette: s.draft.seriesPlan?.palette,
      }),
    [s.draft.briefs, s.draft.seriesPlan, hasDirectorPlan, companionAllowed],
  )
  const briefStaleIndexes = useMemo(() => evaluateBriefsStaleness(s.draft), [s.draft])
  const briefWarningMessages = useMemo(() => {
    const messages: string[] = []
    if (briefConflicts.length > 0) {
      messages.push(
        `${conflictIndexes.length > 8 ? `第 ${conflictIndexes.slice(0, 8).join('、')} 等 ${conflictIndexes.length} 张` : `第 ${conflictIndexes.join('、')} 张`}含“${conflictWords.join('、')}”等依赖手指的手势，当前形象不适合`,
      )
    }
    if (!briefIssues.ok) messages.push(...briefIssues.messages)
    return messages
  }, [briefConflicts.length, conflictIndexes, conflictWords, briefIssues])
  const characterRefCount = s.characterRefs.length
  const stalePanels = useMemo(() => {
    const map: Record<number, string[]> = {}
    for (const item of s.draft.copy) {
      for (const panel of ['top', 'bottom'] as const) {
        const key = item.index * 2 + (panel === 'top' ? 0 : 1)
        if (!s.panels[key]) continue
        const evaluation = evaluatePanelStaleness(s.draft, item.index, panel, characterRefCount)
        if (evaluation.stale) map[key] = evaluation.messages
      }
    }
    return map
  }, [s.draft, s.panels, characterRefCount])
  const timeline = deriveRedrawTimeline({
    parsing: s.parsing,
    ocrBusy: s.ocrBusy,
    briefBusy: s.briefBusy || s.seriesPlanBusy,
    characterLoading: s.characterLoading,
    publishBusy: s.publishBusy,
    tagBusy: s.tagBusy,
    generating: s.generating,
    generatingDone: s.generatingDone,
    generatingTotal: s.generatingTotal,
    composing: s.composing,
    exporting: s.exporting,
    question: s.draft.question,
    copy: s.draft.copy,
    briefs: s.draft.briefs,
    characterRefs: s.characterRefs,
    stylePrompt: s.draft.stylePrompt,
    publish: s.draft.publish,
    manualQa: s.draft.manualQa,
    composed: s.composed,
    composedQa: s.composedQa,
    history: s.history,
    historyId: s.draft.historyId,
  })
  function openSource(sourceIndex: number) {
    const images = Object.entries(s.sourceImages)
      .map(([rawKey, src]) => ({ index: Number(rawKey), src }))
      .filter(({ index, src }) => Number.isFinite(index) && Boolean(src))
      .sort((a, b) => a.index - b.index)
      .map(({ index, src }) => ({
        id: `source-${index}`,
        src,
        alt: `原图 ${index + 1}`,
        title: `原图 ${index + 1}`,
      }))
    const target = images.findIndex((image) => image.id === `source-${sourceIndex}`)
    if (target >= 0) viewer.open(images, target, { allowDownload: true })
  }

  function openComposed(index: number) {
    const images = composedIndexes.map((itemIndex) => ({
      id: `composed-${itemIndex}`,
      src: s.composed[itemIndex] as string,
      alt: `成图 ${itemIndex + 1}`,
      title: `成图 ${itemIndex + 1}`,
    }))
    const target = images.findIndex((image) => image.id === `composed-${index}`)
    if (target >= 0) viewer.open(images, target, { allowDownload: true })
  }

  function openRefs() {
    if (s.characterRefs.length === 0) return
    viewer.open(
      s.characterRefs.map((src, index) => ({
        id: `character-ref-${index}`,
        src,
        alt: `角色参考图 ${index + 1}`,
        title: `角色参考图 ${index + 1}`,
      })),
      0,
      { allowDownload: true },
    )
  }

  async function refreshCharacters() {
    setCharactersLoading(true)
    try {
      await s.loadCharacters()
    } finally {
      setCharactersLoading(false)
    }
  }

  const questionText = s.draft.question.trim()

  function lowScorePanels(targets: number[]): Array<{ index: number; panel: 'top' | 'bottom' }> {
    const out: Array<{ index: number; panel: 'top' | 'bottom' }> = []
    for (const index of targets) {
      for (const panel of ['top', 'bottom'] as const) {
        const brief = s.draft.briefs.find((item) => item.index === index)?.[panel]
        if (!brief || isLegacyPanelBrief(brief)) continue
        const score =
          briefIssues.panelScores[`${index}:${panel}`]?.score ??
          scorePanelBrief(brief, { seriesPalette: s.draft.seriesPlan?.palette }).score
        if (score < 65) out.push({ index, panel })
      }
    }
    return out
  }

  function confirmWeakPanels(targets: number[]): { ok: boolean; force: boolean } {
    const weak = lowScorePanels(targets)
    if (weak.length === 0) return { ok: true, force: false }
    const labels = weak.map((task) => `第 ${task.index + 1} 张${task.panel === 'top' ? '上' : '下'}格`).join('、')
    return { ok: window.confirm(`${labels}分镜丰富度低于 65，仍要生成吗？`), force: true }
  }

  function handleGeneratePanelsClick() {
    const { ok, force } = confirmWeakPanels(s.draft.selected)
    if (!ok) return
    void s.generatePanels(undefined, force ? { force: true } : undefined)
  }

  function handleGenerateImageClick(index: number) {
    const { ok, force } = confirmWeakPanels([index])
    if (!ok) return
    void s.generateImage(index, force ? { force: true } : undefined)
  }

  function handleRegenerateImageClick(index: number) {
    const { ok, force } = confirmWeakPanels([index])
    if (!ok) return
    void s.regenerateImage(index, force ? { force: true } : undefined)
  }

  function hasEditedBriefs(): boolean {
    return s.draft.briefs.some(
      (item) => (item.top.editedFields?.length ?? 0) > 0 || (item.bottom.editedFields?.length ?? 0) > 0,
    )
  }

  function handleRegenerateAllBriefs() {
    if (hasEditedBriefs() && !window.confirm('重新生成分镜会覆盖已手改的分镜字段，是否继续？')) return
    void s.regenerateBriefs()
  }

  function handleRegenerateSeriesPlan() {
    if (hasEditedBriefs() && !window.confirm('重新规划整组会同时重新生成全部分镜，覆盖已手改的分镜字段，是否继续？'))
      return
    void s.regenerateSeriesPlan()
  }

  function handleRegeneratePanel(index: number, panel: 'top' | 'bottom') {
    const brief = s.draft.briefs.find((entry) => entry.index === index)?.[panel]
    const edited = brief?.editedFields ?? []
    if (edited.length > 0 && !window.confirm(`重新生成此格会覆盖已手改字段：${edited.join('、')}，是否继续？`)) return
    void s.regeneratePanelBrief(index, panel, 'full')
  }

  function jumpToIssue(issue: PanelFieldIssue) {
    const element = document.getElementById(`brief-${issue.index}-${issue.panel}-${issue.field}`)
    if (!element) return
    element.scrollIntoView({ behavior: 'smooth', block: 'center' })
    const input = element.querySelector('textarea, input') as HTMLElement | null
    input?.focus()
  }

  return (
    <section className="rdx-workbench" aria-label="双格图文工作台">
      <div className="rdx-toolbar">
        <div className="rdx-toolbar-status">
          {s.parsing || s.ocrBusy || s.seriesPlanBusy || s.briefBusy || s.generating || s.composing || s.exporting ? (
            <Spinner className="h-3.5 w-3.5" />
          ) : (
            <span className="rdx-dot" aria-hidden="true" />
          )}
          <span>
            {s.parseMessage ||
              s.statusMessage ||
              (questionText
                ? '来自一句话起稿：已填入双格文案与分镜，下一步选形象并生成。'
                : '粘贴链接开始：解析原图与两格文案，选形象，生成，导出。')}
          </span>
        </div>
        <div className="rdx-toolbar-meta">
          <Badge tone="accent">复古图鉴版</Badge>
          <Badge tone="muted">
            {REDRAW_CANVAS.width}×{REDRAW_CANVAS.height}
          </Badge>
          <Badge tone="muted">
            单格 {REDRAW_PANEL.width}×{REDRAW_PANEL.height}
          </Badge>
          <Badge tone="muted">{REDRAW_TITLE.fontSize}px 标题</Badge>
        </div>
      </div>

      {s.error ? (
        <div className="rdx-error" role="alert">
          <Info className="h-4 w-4 shrink-0" />
          <span className="min-w-0 flex-1">{s.error}</span>
          <button type="button" className="rdx-icon-btn" aria-label="关闭错误提示" onClick={s.clearError}>
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : null}

      <div className="rdx-layout">
        <RedrawTimeline timeline={timeline} />
        <div className="rdx-cards">
          <SectionCard
            id="rdx-step-source"
            step="01"
            title="内容来源"
            icon={<Link2 className="h-4 w-4" />}
            badge={
              <Badge tone={s.parsing ? 'info' : questionText || source ? 'success' : 'muted'}>
                {s.parsing ? '处理中' : questionText ? '来自一句话' : source ? '已解析' : '未开始'}
              </Badge>
            }
          >
            {questionText ? (
              <div className="rdx-source">
                <div className="rdx-source-main">
                  <h3>来自一句话</h3>
                  <p className="rdx-source-caption">{questionText}</p>
                  <p className="rdx-hint">封面标题将锁定为以上输入原句；生成发布文案后可在封面方案中查看。</p>
                </div>
                {s.draft.warnings.length > 0 ? (
                  <details className="rdx-details" open>
                    <summary>提示与警告（{s.draft.warnings.length}）</summary>
                    <ul className="rdx-warnings">
                      {s.draft.warnings.map((warning) => (
                        <li key={warning}>{warning}</li>
                      ))}
                    </ul>
                  </details>
                ) : null}
              </div>
            ) : (
              <>
                <div className="rdx-link-row">
                  <Input
                    value={s.draft.urlInput}
                    onChange={(event) => s.setUrlInput(event.target.value)}
                    placeholder="粘贴小红书 / 抖音链接或整段分享文案"
                    aria-label="链接"
                    onKeyDown={(event) => {
                      if (event.key !== 'Enter' || s.parsing) return
                      void s.parseLink(s.draft.urlInput)
                    }}
                  />
                  {s.parsing ? (
                    <Button variant="secondary" onClick={s.stopParse} leftIcon={<Square className="h-3.5 w-3.5" />}>
                      停止
                    </Button>
                  ) : (
                    <Button
                      variant="primary"
                      onClick={() => void s.parseLink(s.draft.urlInput)}
                      leftIcon={<ScanText className="h-3.5 w-3.5" />}
                    >
                      解析链接
                    </Button>
                  )}
                </div>
                <p className="rdx-hint">
                  {s.health
                    ? s.health.ego
                      ? `解析服务在线 · ${s.health.platforms.map((platform) => platformLabel(platform)).join(' / ')} · 自动识别版式并拆解为上下双格`
                      : '解析服务离线：需要本机安装并启动 ego-browser'
                    : '解析依赖本机 /api/link 管道（dev/preview）与 ego-browser；静态部署不可用。'}
                </p>
                {source ? (
                  <div className="rdx-source">
                    <div className="rdx-source-main">
                      <h3>{source.title || '未命名来源'}</h3>
                      <p>
                        {platformLabel(source.platform)} · {source.author || '未知作者'} ·{' '}
                        {formatShortDateTime(source.publishedAt) || '未知时间'} · {source.imageUrls.length} 张原图
                      </p>
                      {source.caption ? <p className="rdx-source-caption">{source.caption}</p> : null}
                    </div>
                    <div className="rdx-source-stats">
                      <span>赞 {source.stats.likes ?? '—'}</span>
                      <span>藏 {source.stats.collects ?? '—'}</span>
                      <span>评 {source.stats.comments ?? '—'}</span>
                      <span>转 {source.stats.shares ?? '—'}</span>
                    </div>
                    {s.draft.warnings.length > 0 ? (
                      <details className="rdx-details" open>
                        <summary>解析警告（{s.draft.warnings.length}）</summary>
                        <ul className="rdx-warnings">
                          {s.draft.warnings.map((warning) => (
                            <li key={warning}>{warning}</li>
                          ))}
                        </ul>
                      </details>
                    ) : null}
                  </div>
                ) : null}
              </>
            )}
          </SectionCard>

          <SectionCard
            id="rdx-step-copy"
            step="02"
            title="文案与分镜"
            icon={<ClipboardList className="h-4 w-4" />}
            badge={
              <Badge tone={copy.length > 0 ? 'success' : 'muted'}>
                {copy.length > 0 ? `${copy.length} 张` : '待解析'}
              </Badge>
            }
            actions={
              copy.length > 0 ? (
                <div className="rdx-actions-row">
                  <Button size="sm" variant="ghost" onClick={s.selectAll}>
                    全选
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    loading={s.seriesPlanBusy}
                    onClick={handleRegenerateSeriesPlan}
                    leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
                  >
                    重新规划整组
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    loading={s.briefBusy}
                    onClick={handleRegenerateAllBriefs}
                    leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
                  >
                    重新生成分镜
                  </Button>
                </div>
              ) : null
            }
          >
            {copy.length === 0 ? (
              <p className="rdx-empty">
                解析链接或使用「一句话起稿」后，这里会出现上下双格文案和插画简述；原图双格保持原样，单格和多格自动拆分，文案和简述都可以改。
              </p>
            ) : (
              <>
                {briefWarningMessages.length > 0 ? (
                  <div className="rdx-brief-warning" role="status">
                    <div>
                      <b>分镜需要优化</b>
                      {briefConflicts.length > 0 ? (
                        <span>
                          {conflictIndexes.length > 8
                            ? `第 ${conflictIndexes.slice(0, 8).join('、')} 等 ${conflictIndexes.length} 张`
                            : `第 ${conflictIndexes.join('、')} 张`}
                          含“{conflictWords.join('、')}”等依赖手指的手势，当前形象不适合
                        </span>
                      ) : null}
                      {briefIssues.fieldIssues.slice(0, 8).map((issue) => (
                        <button
                          type="button"
                          key={`${issue.index}:${issue.panel}:${issue.field}:${issue.code}`}
                          className="rdx-issue-link"
                          onClick={() => jumpToIssue(issue)}
                        >
                          第 {issue.index + 1} 张{issue.panel === 'top' ? '上' : '下'}格：{issue.message}
                        </button>
                      ))}
                      {briefIssues.fieldIssues.length === 0
                        ? briefIssues.messages.slice(0, 6).map((message) => <span key={message}>{message}</span>)
                        : null}
                    </div>
                    <Button size="sm" variant="secondary" loading={s.briefBusy} onClick={handleRegenerateAllBriefs}>
                      重新生成分镜并优化
                    </Button>
                  </div>
                ) : null}
                {s.draft.seriesPlan ? (
                  <SeriesPlanEditor
                    plan={s.draft.seriesPlan}
                    companionAllowed={companionAllowed}
                    busy={s.seriesPlanBusy}
                    onRegenerate={handleRegenerateSeriesPlan}
                    onChange={(index, patch) => s.updateSeriesCard(index, patch)}
                  />
                ) : null}
                <div className="rdx-copy-list">
                  {copy.map((item) => {
                    const brief = s.draft.briefs.find((entry) => entry.index === item.index)
                    const checked = selected.includes(item.index)
                    const sourceImageIndex = sourceImageIndexOf(item)
                    const sourceSrc = sourceImageIndex === null ? '' : (s.sourceImages[sourceImageIndex] ?? '')
                    const originLabel =
                      item.origin === 'link-text'
                        ? '来自链接文字'
                        : item.origin === 'split'
                          ? '自动拆解'
                          : item.origin === 'question'
                            ? '来自一句话'
                            : '原图双格'
                    return (
                      <div key={item.index} className={cn('rdx-copy-row', !checked && 'rdx-dim')}>
                        <div className="rdx-copy-thumb">
                          {sourceImageIndex !== null && sourceSrc ? (
                            <button
                              type="button"
                              className="rdx-thumb-btn"
                              aria-label={`查看原图 ${sourceImageIndex + 1}`}
                              onClick={() => openSource(sourceImageIndex)}
                            >
                              <img src={sourceSrc} alt={`原图 ${sourceImageIndex + 1}`} />
                            </button>
                          ) : (
                            <span className="rdx-thumb-empty">
                              {sourceImageIndex === null
                                ? item.origin === 'question'
                                  ? '一句话初稿'
                                  : '链接文案'
                                : '无图'}
                            </span>
                          )}
                          <span className="rdx-index-badge">#{item.index + 1}</span>
                        </div>
                        <div className="rdx-copy-fields">
                          {briefStaleIndexes.includes(item.index) ? (
                            <div className="rdx-brief-stale" role="status">
                              <span>本卡文案已改，分镜可能过期</span>
                              <Button
                                size="sm"
                                variant="secondary"
                                loading={s.briefBusy}
                                onClick={() =>
                                  void s.regenerateBriefs({
                                    targets: [
                                      { index: item.index, panel: 'top' },
                                      { index: item.index, panel: 'bottom' },
                                    ],
                                  })
                                }
                              >
                                重新生成本卡分镜
                              </Button>
                            </div>
                          ) : null}
                          {(['top', 'bottom'] as const).map((panel) => {
                            const panelLabel = panel === 'top' ? '上格' : '下格'
                            const copyValue = panel === 'top' ? item.top : item.bottom
                            const briefItem = panel === 'top' ? brief?.top : brief?.bottom
                            const safeBrief = briefItem ?? fallbackPanelBrief()
                            const card = s.draft.seriesPlan?.cards.find((entry) => entry.index === item.index)
                            const beat = panel === 'top' ? card?.beatTop : card?.beatBottom
                            return (
                              <PanelBriefEditor
                                key={panel}
                                imageIndex={item.index}
                                panel={panel}
                                copyValue={copyValue}
                                brief={safeBrief}
                                beat={beat}
                                score={briefIssues.panelScores[`${item.index}:${panel}`]}
                                issues={briefIssues.fieldIssues.filter(
                                  (issue) => issue.index === item.index && issue.panel === panel,
                                )}
                                legacy={isLegacyPanelBrief(briefItem)}
                                stale={briefStaleIndexes.includes(item.index)}
                                companionAllowed={companionAllowed}
                                busyTarget={s.briefBusyTargets.includes(`${item.index}:${panel}`)}
                                onCopyChange={(value) => s.updateCopy(item.index, { [panel]: value })}
                                onUpdate={(patch) => s.updateBrief(item.index, panel, patch)}
                                onRegenerate={() => handleRegeneratePanel(item.index, panel)}
                                onEnrich={() => void s.regeneratePanelBrief(item.index, panel, 'enrich')}
                                onPreview={() =>
                                  setPreviewPrompt({
                                    title: `第 ${item.index + 1} 张${panelLabel}提示词`,
                                    prompt: promptForPanel(s.draft, Math.max(1, characterRefCount), item, brief, panel),
                                  })
                                }
                              />
                            )
                          })}
                        </div>

                        <div className="rdx-copy-side">
                          <div className="rdx-origin-tags">
                            <Badge tone="muted">{originLabel}</Badge>
                            {item.inferredBottom ? <Badge tone="info">下格补写</Badge> : null}
                          </div>
                          <label className="rdx-check">
                            <input type="checkbox" checked={checked} onChange={() => s.toggleSelected(item.index)} />
                            <span>生成</span>
                          </label>
                          {sourceImageIndex !== null && sourceSrc ? (
                            <Button
                              size="sm"
                              variant="ghost"
                              loading={s.ocrBusy}
                              onClick={() => void s.reOcrImage(sourceImageIndex)}
                              leftIcon={<ScanText className="h-3.5 w-3.5" />}
                            >
                              重 OCR
                            </Button>
                          ) : null}
                        </div>
                      </div>
                    )
                  })}
                </div>
                <details className="rdx-details">
                  <summary>来源标注（写入来源分析.md）</summary>
                  <div className="rdx-credit-grid">
                    <Field label="原作者">
                      <Input
                        value={s.draft.credit.originalAuthor}
                        onChange={(event) => s.updateCredit({ originalAuthor: event.target.value })}
                        placeholder="原帖作者 / 账号"
                      />
                    </Field>
                    <Field label="原链接">
                      <Input
                        value={s.draft.credit.originalUrl}
                        onChange={(event) => s.updateCredit({ originalUrl: event.target.value })}
                        placeholder="原帖链接"
                      />
                    </Field>
                    <Field label="授权 / 备注">
                      <Input
                        value={s.draft.credit.note}
                        onChange={(event) => s.updateCredit({ note: event.target.value })}
                        placeholder="是否已获授权、二创说明"
                      />
                    </Field>
                  </div>
                </details>
              </>
            )}
          </SectionCard>

          <SectionCard
            id="rdx-step-character"
            step="03"
            title="形象"
            icon={<UserRound className="h-4 w-4" />}
            badge={
              <Badge tone={s.characterRefs.length > 0 ? 'success' : 'muted'}>
                {s.characterRefs.length > 0 ? `参考图 ${s.characterRefs.length}` : '未选择'}
              </Badge>
            }
          >
            <div className="rdx-mode-tabs" role="tablist" aria-label="形象来源">
              {MODES.map((mode) => {
                const active = s.draft.characterMode === mode.id
                const Icon = mode.icon
                return (
                  <button
                    key={mode.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    className={cn('rdx-mode-tab', active && 'rdx-mode-tab-active')}
                    onClick={() => s.setCharacterMode(mode.id)}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {mode.label}
                  </button>
                )
              })}
            </div>

            {s.draft.characterMode === 'card' ? (
              <div className="rdx-mode-body">
                <div className="rdx-link-row">
                  <Select
                    value={s.draft.characterCardId}
                    aria-label="选择角色卡"
                    onChange={(event) => {
                      if (event.target.value) void s.selectCharacterCard(event.target.value)
                    }}
                  >
                    <option value="">选择一张角色卡</option>
                    {s.characters
                      .filter((card) => !card.archived)
                      .map((card) => (
                        <option key={card.id} value={card.id}>
                          {card.name}
                          {card.species ? ` · ${card.species}` : ''}
                        </option>
                      ))}
                  </Select>
                  <Button
                    variant="secondary"
                    loading={charactersLoading || s.characterLoading}
                    onClick={() => void refreshCharacters()}
                    leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
                  >
                    刷新
                  </Button>
                </div>
                <p className="rdx-hint">
                  从角色卡读取封面 + 参考图（最多 3 张）和角色提示词；内置角色会在首次打开时自动补齐。
                </p>
              </div>
            ) : null}

            {s.draft.characterMode === 'upload' ? (
              <div className="rdx-mode-body">
                <div className="rdx-upload-row">
                  <label className="rdx-upload">
                    <Upload className="h-3.5 w-3.5" />
                    选择参考图
                    <input
                      type="file"
                      accept="image/*"
                      className="rdx-file-input"
                      onChange={(event) => {
                        const file = event.target.files?.[0]
                        if (file) void s.uploadCharacter(file)
                        event.currentTarget.value = ''
                      }}
                    />
                  </label>
                  <span className="rdx-hint">支持 PNG / JPG / WebP，自动压到长边 1536。</span>
                </div>
                <div className="rdx-credit-grid">
                  <Field label="角色名称（可选）">
                    <Input
                      value={s.draft.characterName}
                      onChange={(event) => s.setCharacterName(event.target.value)}
                      placeholder="例如：蓝色小海豚"
                    />
                  </Field>
                  <Field label="补充描述（可选）">
                    <Input
                      value={s.draft.characterDescription}
                      onChange={(event) => s.setCharacterDescription(event.target.value)}
                      placeholder="不填时完全以参考图为准"
                    />
                  </Field>
                </div>
              </div>
            ) : null}

            {s.draft.characterMode === 'text' ? (
              <div className="rdx-mode-body">
                <div className="rdx-credit-grid">
                  <Field label="角色名称">
                    <Input
                      value={s.draft.characterName}
                      onChange={(event) => s.setCharacterName(event.target.value)}
                      placeholder="例如：蓝色小海豚"
                    />
                  </Field>
                  <Field label="角色描述" hint="写清物种、比例、配色、服装、标志物。">
                    <Textarea
                      rows={3}
                      value={s.draft.characterDescription}
                      onChange={(event) => s.setCharacterDescription(event.target.value)}
                      placeholder="例如：一只蓝色卡通小海豚，大蓝眼睛、白色肚皮、白色纸尿裤正面印着小海豚、蓝色鱼鳍和尾巴"
                    />
                  </Field>
                </div>
                <div className="rdx-actions-row">
                  <Button
                    variant="secondary"
                    loading={s.characterLoading}
                    disabled={!s.draft.characterDescription.trim()}
                    onClick={() => void s.generateCharacterRef()}
                    leftIcon={<ImagePlus className="h-3.5 w-3.5" />}
                  >
                    生成形象参考图
                  </Button>
                  <span className="rdx-hint">先生成一张参考图，后续单格都用它保持角色一致；改描述后建议重新生成。</span>
                </div>
              </div>
            ) : null}

            <div className="rdx-refs">
              {s.characterRefs.length > 0 ? (
                <>
                  {s.characterRefs.map((src, index) => (
                    <button
                      key={src}
                      type="button"
                      className="rdx-ref"
                      aria-label={`查看角色参考图 ${index + 1}`}
                      onClick={openRefs}
                    >
                      <img src={src} alt={`角色参考图 ${index + 1}`} />
                    </button>
                  ))}
                  {s.draft.characterLabel ? <span className="rdx-ref-label">{s.draft.characterLabel}</span> : null}
                </>
              ) : (
                <span className="rdx-hint">还没有角色参考图。</span>
              )}
            </div>
          </SectionCard>

          <SectionCard
            id="rdx-step-style"
            step="04"
            title="风格与模板"
            icon={<Palette className="h-4 w-4" />}
            badge={
              <Badge tone={s.draft.useCharacterStyle && s.draft.styleOverride ? 'info' : 'muted'}>
                {s.draft.useCharacterStyle && s.draft.styleOverride ? '角色自带画风' : '默认复古图鉴'}
              </Badge>
            }
          >
            <div className="rdx-spec-chips">
              <span>
                画布 {REDRAW_CANVAS.width}×{REDRAW_CANVAS.height}
              </span>
              <span>
                单格 {REDRAW_PANEL.width}×{REDRAW_PANEL.height}
              </span>
              <span>标题 {REDRAW_TITLE.fontSize}px</span>
              <span>间距 {REDRAW_GAP}px</span>
              <span>吸管体</span>
              <span>#3B2A1E</span>
            </div>
            <label className="rdx-check">
              <input
                type="checkbox"
                checked={s.draft.useCharacterStyle === true}
                onChange={(event) => s.setUseCharacterStyle(event.target.checked)}
              />
              <span>使用角色卡自带画风（默认关闭，推荐保留默认复古图鉴风格）</span>
            </label>
            {s.draft.useCharacterStyle && !s.draft.styleOverride ? (
              <p className="rdx-hint">当前角色卡没有填写「出图画风」，仍使用默认复古图鉴风格。</p>
            ) : null}
            {s.draft.useCharacterStyle && s.draft.styleOverride ? (
              <p className="rdx-hint">
                已显式启用角色自带画风，覆盖复古图鉴画风；羊皮纸底、固定外框与上下双格版式保持不变。
              </p>
            ) : (
              <p className="rdx-hint">默认使用做旧羊皮纸 + 铜版画墨线淡彩风格，并附带复古画风参考图。</p>
            )}
            <details className="rdx-details">
              <summary>
                {s.draft.useCharacterStyle && s.draft.styleOverride
                  ? '风格提示词（当前角色自带）'
                  : '风格提示词（可编辑）'}
              </summary>
              <div className="rdx-style-box">
                <Textarea
                  rows={7}
                  value={
                    s.draft.useCharacterStyle && s.draft.styleOverride
                      ? s.draft.styleOverride.prompt
                      : s.draft.stylePrompt
                  }
                  readOnly={Boolean(s.draft.useCharacterStyle && s.draft.styleOverride)}
                  onChange={(event) => s.setStylePrompt(event.target.value)}
                  aria-label="风格提示词"
                />
                <div className="rdx-actions-row">
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={s.resetStylePrompt}
                    leftIcon={<RotateCcw className="h-3.5 w-3.5" />}
                  >
                    {s.draft.useCharacterStyle && s.draft.styleOverride
                      ? '清除角色画风并恢复默认复古图鉴风格'
                      : '恢复默认复古图鉴风格'}
                  </Button>
                </div>
              </div>
            </details>
          </SectionCard>

          <PublishCard />

          <SectionCard
            id="rdx-step-generate"
            step="06"
            title="生成"
            icon={<Play className="h-4 w-4" />}
            badge={
              <Badge
                tone={
                  s.generating ? 'info' : failedCount > 0 ? 'danger' : composedIndexes.length > 0 ? 'success' : 'muted'
                }
              >
                {s.generating
                  ? `生成中 ${s.generatingDone}/${s.generatingTotal}`
                  : `${composedIndexes.length}/${copy.length || 0} 张已合成`}
              </Badge>
            }
            actions={
              copy.length > 0 ? (
                <div className="rdx-actions-row">
                  {s.generating ? (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={s.stopGenerate}
                      leftIcon={<Square className="h-3.5 w-3.5" />}
                    >
                      停止
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      variant="primary"
                      disabled={selected.length === 0 || s.characterRefs.length === 0}
                      onClick={handleGeneratePanelsClick}
                      leftIcon={<Play className="h-3.5 w-3.5" />}
                    >
                      开始生成
                    </Button>
                  )}
                  {failedCount > 0 && !s.generating ? (
                    <Button size="sm" variant="secondary" onClick={() => void s.retryFailed()}>
                      重试失败（{failedCount} 格）
                    </Button>
                  ) : null}
                  {(Object.keys(s.panels).length > 0 || composedIndexes.length > 0) && !s.generating ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        if (window.confirm('清空所有已生成的单格与成图？来源图、文案和形象参考图会保留。')) {
                          void s.clearPanels()
                        }
                      }}
                    >
                      清空成图
                    </Button>
                  ) : null}
                </div>
              ) : null
            }
          >
            {copy.length === 0 ? (
              <p className="rdx-empty">先解析链接并确认文案。</p>
            ) : (
              <>
                <div className="rdx-gen-meta">
                  <span>
                    已选 {selected.length} / {copy.length} 张，共 {selected.length * 2} 格；单格 3840×2560，2
                    并发。单张生成/重做只对勾选的图片生效。
                  </span>
                  {s.characterRefs.length === 0 ? (
                    <span className="rdx-warn-inline">先在 03 选一个形象参考图，才能开始生成。</span>
                  ) : null}
                </div>
                <div className="rdx-progress" aria-hidden={!s.generating}>
                  <span
                    className="rdx-progress-bar"
                    style={{
                      width: `${s.generatingTotal > 0 ? Math.round((s.generatingDone / s.generatingTotal) * 100) : 0}%`,
                    }}
                  />
                </div>
                <div className="rdx-gen-grid">
                  {copy.map((item) => {
                    const topKey = item.index * 2
                    const bottomKey = item.index * 2 + 1
                    const topMeta = s.panelMeta[topKey]
                    const bottomMeta = s.panelMeta[bottomKey]
                    const composed = s.composed[item.index]
                    const sourceImageIndex = sourceImageIndexOf(item)
                    const sourceSrc = sourceImageIndex === null ? '' : (s.sourceImages[sourceImageIndex] ?? '')
                    const mid = s.panels[topKey] || s.panels[bottomKey] || sourceSrc
                    const isSelected = selected.includes(item.index)
                    return (
                      <article key={item.index} className={cn('rdx-gen-card', !isSelected && 'rdx-dim')}>
                        <button
                          type="button"
                          className="rdx-gen-preview"
                          aria-label={`查看第 ${item.index + 1} 张`}
                          onClick={() => {
                            if (composed) openComposed(item.index)
                            else if (sourceImageIndex !== null) openSource(sourceImageIndex)
                          }}
                        >
                          {mid ? <img src={composed || mid} alt={`第 ${item.index + 1} 张`} /> : <span>无图</span>}
                          <span className="rdx-index-badge">#{item.index + 1}</span>
                          {composed ? <span className="rdx-done-badge">已合成</span> : null}
                        </button>
                        {stalePanels[topKey] || stalePanels[bottomKey] ? (
                          <div className="rdx-stale-hint">
                            <span className="rdx-stale-badge">待重新生成</span>
                            <span>
                              {[...(stalePanels[topKey] ?? []), ...(stalePanels[bottomKey] ?? [])].join('；')}
                            </span>
                          </div>
                        ) : null}
                        <div className="rdx-gen-status">
                          <div className="rdx-gen-panel-status">
                            <span
                              className={cn(
                                'rdx-status-dot',
                                `rdx-status-${topMeta?.status ?? (s.panels[topKey] ? 'done' : 'idle')}`,
                              )}
                            />
                            <span>上格</span>
                            <span className="rdx-status-text">
                              {topMeta?.status === 'error'
                                ? '失败'
                                : topMeta?.status === 'generating'
                                  ? '生成中…'
                                  : s.panels[topKey]
                                    ? '完成'
                                    : '待生成'}
                            </span>
                            {topMeta?.status === 'error' ? (
                              <button
                                type="button"
                                className="rdx-retry"
                                onClick={() => void s.retryPanel(item.index, 'top')}
                              >
                                重试
                              </button>
                            ) : s.panels[topKey] && topMeta?.status !== 'generating' ? (
                              <button
                                type="button"
                                className="rdx-retry"
                                onClick={() => void s.retryPanel(item.index, 'top')}
                              >
                                重做
                              </button>
                            ) : null}
                          </div>
                          <div className="rdx-gen-panel-status">
                            <span
                              className={cn(
                                'rdx-status-dot',
                                `rdx-status-${bottomMeta?.status ?? (s.panels[bottomKey] ? 'done' : 'idle')}`,
                              )}
                            />
                            <span>下格</span>
                            <span className="rdx-status-text">
                              {bottomMeta?.status === 'error'
                                ? '失败'
                                : bottomMeta?.status === 'generating'
                                  ? '生成中…'
                                  : s.panels[bottomKey]
                                    ? '完成'
                                    : '待生成'}
                            </span>
                            {bottomMeta?.status === 'error' ? (
                              <button
                                type="button"
                                className="rdx-retry"
                                onClick={() => void s.retryPanel(item.index, 'bottom')}
                              >
                                重试
                              </button>
                            ) : s.panels[bottomKey] && bottomMeta?.status !== 'generating' ? (
                              <button
                                type="button"
                                className="rdx-retry"
                                onClick={() => void s.retryPanel(item.index, 'bottom')}
                              >
                                重做
                              </button>
                            ) : null}
                          </div>
                        </div>
                        {isSelected ? (
                          <div className="rdx-gen-actions">
                            {!(s.panels[topKey] && s.panels[bottomKey]) ? (
                              <Button
                                size="sm"
                                variant="secondary"
                                disabled={s.generating || s.characterRefs.length === 0}
                                onClick={() => handleGenerateImageClick(item.index)}
                              >
                                生成这张
                              </Button>
                            ) : null}
                            {s.panels[topKey] || s.panels[bottomKey] ? (
                              <Button
                                size="sm"
                                variant="ghost"
                                disabled={s.generating || s.characterRefs.length === 0}
                                onClick={() => handleRegenerateImageClick(item.index)}
                              >
                                重做这张
                              </Button>
                            ) : null}
                          </div>
                        ) : null}
                        {topMeta?.error || bottomMeta?.error ? (
                          <p className="rdx-gen-error">{topMeta?.error || bottomMeta?.error}</p>
                        ) : null}
                      </article>
                    )
                  })}
                </div>
              </>
            )}
          </SectionCard>

          <SectionCard
            id="rdx-step-qa"
            step="07"
            title="质检"
            icon={<ShieldCheck className="h-4 w-4" />}
            badge={
              <Badge tone={composedIndexes.length > 0 ? 'success' : 'muted'}>
                {composedIndexes.length > 0 ? `${composedIndexes.length} 张待检` : '待合成'}
              </Badge>
            }
            actions={
              panelReadyIndexes.length > 0 ? (
                <div className="rdx-actions-row">
                  {composedIndexes.length > 0 ? (
                    <Button
                      size="sm"
                      variant="secondary"
                      loading={composedIndexes.some((index) => s.characterQa[index]?.status === 'running')}
                      onClick={() => void s.runCharacterQa()}
                      leftIcon={<ScanText className="h-3.5 w-3.5" />}
                    >
                      运行角色质检
                    </Button>
                  ) : null}
                  <Button
                    size="sm"
                    variant="secondary"
                    loading={s.composing}
                    onClick={() => void s.composeAll()}
                    leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
                  >
                    全部重新合成
                  </Button>
                </div>
              ) : null
            }
          >
            {composedIndexes.length === 0 ? (
              <p className="rdx-empty">
                {panelReadyIndexes.length > 0
                  ? `已有 ${panelReadyIndexes.length} 张上下格就绪但还没有成图，请点「全部重新合成」；失败原因会显示在顶部错误栏。`
                  : '两格都生成后会自动合成；改过文案或简述后点「全部重新合成」刷新标题与 QA。'}
              </p>
            ) : (
              <>
                <div className="rdx-table-wrap">
                  <table className="rdx-table">
                    <thead>
                      <tr>
                        <th>图号</th>
                        <th>尺寸</th>
                        <th>边框</th>
                        <th>标题</th>
                        <th>角色审核</th>
                        <th>问题</th>
                      </tr>
                    </thead>
                    <tbody>
                      {composedIndexes.map((index) => {
                        const qa = s.composedQa[index]
                        const characterQa = s.characterQa[index]
                        const characterIssues =
                          characterQa?.result && !characterQa.result.passed
                            ? [
                                ...characterQa.result.missing,
                                ...characterQa.result.detailIssues,
                                ...(characterQa.result.richnessIssues ?? []),
                                ...(characterQa.result.seriesIssues ?? []),
                                ...(characterQa.result.expressivenessIssues ?? []),
                                ...(characterQa.result.characterChangeIssues ?? []),
                                ...(characterQa.result.companionIssues ?? []),
                                ...(characterQa.result.sceneDepthIssues ?? []),
                              ]
                            : []
                        const characterCell =
                          characterQa?.status === 'running' ? (
                            '检查中…'
                          ) : characterQa?.status === 'error' ? (
                            `失败：${characterQa.error ?? '未知错误'}`
                          ) : characterQa?.result ? (
                            characterQa.result.passed ? (
                              '通过'
                            ) : (
                              <>
                                <span>需补：{characterIssues.join('；') || '细节不足'}</span>
                                {characterQa.result.suggestion ? (
                                  <span className="rdx-hint"> 建议：{characterQa.result.suggestion}</span>
                                ) : null}
                                <button
                                  type="button"
                                  className="rdx-retry"
                                  disabled={s.generating || !selected.includes(index)}
                                  onClick={() => handleRegenerateImageClick(index)}
                                >
                                  按问题重做
                                </button>
                              </>
                            )
                          ) : (
                            '—'
                          )
                        if (!qa) {
                          return (
                            <tr key={index}>
                              <td>#{index + 1}</td>
                              <td>—</td>
                              <td>—</td>
                              <td>—</td>
                              <td className="rdx-table-issues">{characterCell}</td>
                              <td>未检查</td>
                            </tr>
                          )
                        }
                        const sizeOk = qa.width === REDRAW_CANVAS.width && qa.height === REDRAW_CANVAS.height
                        const titleOk = qa.titles.every((title) => title.ok)
                        return (
                          <tr key={index}>
                            <td>#{index + 1}</td>
                            <td>{sizeOk ? `${qa.width}×${qa.height}` : `${qa.width}×${qa.height} 不符`}</td>
                            <td>{qa.border.ok ? '通过' : '异常'}</td>
                            <td>{titleOk ? '通过' : '异常'}</td>
                            <td className="rdx-table-issues">{characterCell}</td>
                            <td className="rdx-table-issues">{qa.issues.length > 0 ? qa.issues.join('；') : '—'}</td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
                <div className="rdx-checks">
                  <label className="rdx-check">
                    <input
                      type="checkbox"
                      checked={s.draft.manualQa.copy}
                      onChange={(event) => s.setManualQa('copy', event.target.checked)}
                    />
                    <span>文案与原文一致，未加字、未改写</span>
                  </label>
                  <label className="rdx-check">
                    <input
                      type="checkbox"
                      checked={s.draft.manualQa.character}
                      onChange={(event) => s.setManualQa('character', event.target.checked)}
                    />
                    <span>角色在各格中一致</span>
                  </label>
                  <label className="rdx-check">
                    <input
                      type="checkbox"
                      checked={s.draft.manualQa.leak}
                      onChange={(event) => s.setManualQa('leak', event.target.checked)}
                    />
                    <span>画面没有参考图文字、署名、品牌、水印或 logo</span>
                  </label>
                  <label className="rdx-check">
                    <input
                      type="checkbox"
                      checked={s.draft.manualQa.visual}
                      onChange={(event) => s.setManualQa('visual', event.target.checked)}
                    />
                    <span>目视通过：羊皮纸、双线框、墨线淡彩、上下双格完整</span>
                  </label>
                  <label className="rdx-check">
                    <input
                      type="checkbox"
                      checked={s.draft.manualQa.publish}
                      onChange={(event) => s.setManualQa('publish', event.target.checked)}
                    />
                    <span>标题、正文、话题标签已检查</span>
                  </label>
                </div>
              </>
            )}
          </SectionCard>

          <SectionCard
            id="rdx-step-export"
            step="08"
            title="导出"
            icon={<Package className="h-4 w-4" />}
            badge={<Badge tone={composedIndexes.length > 0 ? 'accent' : 'muted'}>全流程交付包</Badge>}
          >
            <div className="rdx-export-row">
              <Button
                variant="primary"
                loading={s.exporting}
                disabled={composedIndexes.length === 0}
                onClick={() => void s.exportPackage()}
                leftIcon={<Download className="h-4 w-4" />}
              >
                {s.exporting ? '打包中…' : '导出全流程交付包'}
              </Button>
              <span className="rdx-hint">
                {composedIndexes.length > 0
                  ? `将提前重新合成 ${composedIndexes.length} 张图，确保标题与当前文案一致。`
                  : '生成并合成至少一张图后可导出。'}
              </span>
            </div>
            <div className="rdx-export-list">
              <div>
                <b>images/</b> 00-cover.png 封面 + 01.png … 成图（1080×1408）
              </div>
              <div>
                <b>preview/</b> contact.jpg 预览拼图（封面排首位）
              </div>
              <div>
                <b>reports/</b> source-analysis.md · qa-report.md · copy.md · generation-record.md
              </div>
              <div>
                <b>publish/</b> platforms.md · platforms.json · cover-plan.json · 9 个平台目录（title.txt / body.md /
                tags.txt）
              </div>
              <div>
                <b>prompts/</b> style.txt · NN_top.txt · NN_bottom.txt · cover.txt
              </div>
              <div>
                <b>specs/</b> layout-spec.json
              </div>
              <div>
                <b>manifest.json</b> 文件清单与警告
              </div>
            </div>
          </SectionCard>
        </div>
      </div>
      <RedrawHistoryDrawer />
      {previewPrompt ? (
        <PanelPromptPreview
          title={previewPrompt.title}
          prompt={previewPrompt.prompt}
          onClose={() => setPreviewPrompt(null)}
        />
      ) : null}
    </section>
  )
}
