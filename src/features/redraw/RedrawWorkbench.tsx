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
  Square,
  Type,
  Upload,
  UserRound,
  X,
} from 'lucide-react'
import { type ReactNode, useEffect, useMemo, useState } from 'react'
import { useImageViewer } from '@/components/image-viewer'
import { Badge, Button, Field, Input, Select, Spinner, Textarea } from '@/components/ui'
import { cn } from '@/lib/cn'
import { formatShortDateTime } from '@/lib/date-time'
import { platformLabel } from '@/lib/link/types'
import { type CharacterMode, REDRAW_CANVAS, REDRAW_GAP, REDRAW_PANEL, REDRAW_TITLE } from '@/lib/redraw/template'
import { useRedrawWorkflow } from './useRedrawWorkflow'
import './redraw.css'

const MODES: Array<{ id: CharacterMode; label: string; icon: typeof UserRound }> = [
  { id: 'card', label: '角色卡', icon: UserRound },
  { id: 'upload', label: '上传参考图', icon: Upload },
  { id: 'text', label: '文字描述', icon: Type },
]

function SectionCard({
  step,
  title,
  icon,
  badge,
  actions,
  children,
}: {
  step: string
  title: string
  icon: ReactNode
  badge?: ReactNode
  actions?: ReactNode
  children: ReactNode
}) {
  return (
    <section className="rdx-card">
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

export function RedrawWorkbench() {
  const s = useRedrawWorkflow()
  const viewer = useImageViewer()
  const [urlInput, setUrlInput] = useState('')
  const [charactersLoading, setCharactersLoading] = useState(false)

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
  const failedCount = useMemo(
    () => Object.values(s.panelMeta).filter((meta) => meta.status === 'error').length,
    [s.panelMeta],
  )

  function openSource(index: number) {
    const images = copy
      .map((item) => item.index)
      .filter((itemIndex) => Boolean(s.sourceImages[itemIndex]))
      .map((itemIndex) => ({
        id: `source-${itemIndex}`,
        src: s.sourceImages[itemIndex] as string,
        alt: `原图 ${itemIndex + 1}`,
        title: `原图 ${itemIndex + 1}`,
      }))
    const target = images.findIndex((image) => image.id === `source-${index}`)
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

  return (
    <section className="rdx-workbench" aria-label="双格图文工作台">
      <div className="rdx-toolbar">
        <div className="rdx-toolbar-status">
          {s.parsing || s.ocrBusy || s.briefBusy || s.generating || s.composing || s.exporting ? (
            <Spinner className="h-3.5 w-3.5" />
          ) : (
            <span className="rdx-dot" aria-hidden="true" />
          )}
          <span>{s.parseMessage || s.statusMessage || '粘贴链接开始：解析原图与两格文案，选形象，生成，导出。'}</span>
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

      <SectionCard
        step="01"
        title="贴链接"
        icon={<Link2 className="h-4 w-4" />}
        badge={
          <Badge tone={s.parsing ? 'info' : source ? 'success' : 'muted'}>
            {s.parsing ? '解析中' : source ? '已解析' : '未开始'}
          </Badge>
        }
      >
        <div className="rdx-link-row">
          <Input
            value={urlInput}
            onChange={(event) => setUrlInput(event.target.value)}
            placeholder="粘贴小红书 / 抖音链接或整段分享文案"
            aria-label="链接"
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !s.parsing) void s.parseLink(urlInput)
            }}
          />
          {s.parsing ? (
            <Button variant="secondary" onClick={s.stopParse} leftIcon={<Square className="h-3.5 w-3.5" />}>
              停止
            </Button>
          ) : (
            <Button
              variant="primary"
              onClick={() => void s.parseLink(urlInput)}
              leftIcon={<ScanText className="h-3.5 w-3.5" />}
            >
              解析链接
            </Button>
          )}
        </div>
        <p className="rdx-hint">
          {s.health
            ? s.health.ego
              ? `解析服务在线 · ${s.health.platforms.map((platform) => platformLabel(platform)).join(' / ')} · 只支持图文笔记`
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
      </SectionCard>

      <SectionCard
        step="02"
        title="文案与分镜"
        icon={<ClipboardList className="h-4 w-4" />}
        badge={
          <Badge tone={copy.length > 0 ? 'success' : 'muted'}>{copy.length > 0 ? `${copy.length} 张` : '待解析'}</Badge>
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
                loading={s.briefBusy}
                onClick={() => void s.regenerateBriefs()}
                leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
              >
                重新生成分镜
              </Button>
            </div>
          ) : null
        }
      >
        {copy.length === 0 ? (
          <p className="rdx-empty">解析链接后，这里会出现每张图的上下两格文案和插画简述；文案和简述都可以改。</p>
        ) : (
          <>
            <div className="rdx-copy-list">
              {copy.map((item) => {
                const brief = s.draft.briefs.find((entry) => entry.index === item.index)
                const checked = selected.includes(item.index)
                return (
                  <div key={item.index} className={cn('rdx-copy-row', !checked && 'rdx-dim')}>
                    <div className="rdx-copy-thumb">
                      {s.sourceImages[item.index] ? (
                        <button
                          type="button"
                          className="rdx-thumb-btn"
                          aria-label={`查看第 ${item.index + 1} 张原图`}
                          onClick={() => openSource(item.index)}
                        >
                          <img src={s.sourceImages[item.index]} alt={`第 ${item.index + 1} 张原图`} />
                        </button>
                      ) : (
                        <span className="rdx-thumb-empty">无图</span>
                      )}
                      <span className="rdx-index-badge">#{item.index + 1}</span>
                    </div>
                    <div className="rdx-copy-fields">
                      <div className="rdx-mini-field">
                        <span>上格文案</span>
                        <Textarea
                          rows={2}
                          aria-label={`第 ${item.index + 1} 张上格文案`}
                          value={item.top}
                          onChange={(event) => s.updateCopy(item.index, { top: event.target.value })}
                          placeholder="上格标题"
                        />
                      </div>
                      <div className="rdx-mini-field">
                        <span>下格文案</span>
                        <Textarea
                          rows={2}
                          aria-label={`第 ${item.index + 1} 张下格文案`}
                          value={item.bottom}
                          onChange={(event) => s.updateCopy(item.index, { bottom: event.target.value })}
                          placeholder="下格标题"
                        />
                      </div>
                      <div className="rdx-mini-field">
                        <span>上格插画简述</span>
                        <Textarea
                          rows={2}
                          aria-label={`第 ${item.index + 1} 张上格插画简述`}
                          value={brief?.top ?? ''}
                          onChange={(event) => s.updateBrief(item.index, { top: event.target.value })}
                          placeholder="角色动作 + 3–5 个象征物"
                        />
                      </div>
                      <div className="rdx-mini-field">
                        <span>下格插画简述</span>
                        <Textarea
                          rows={2}
                          aria-label={`第 ${item.index + 1} 张下格插画简述`}
                          value={brief?.bottom ?? ''}
                          onChange={(event) => s.updateBrief(item.index, { bottom: event.target.value })}
                          placeholder="角色动作 + 3–5 个象征物"
                        />
                      </div>
                    </div>
                    <div className="rdx-copy-side">
                      <label className="rdx-check">
                        <input type="checkbox" checked={checked} onChange={() => s.toggleSelected(item.index)} />
                        <span>生成</span>
                      </label>
                      <Button
                        size="sm"
                        variant="ghost"
                        loading={s.ocrBusy}
                        onClick={() => void s.reOcrImage(item.index)}
                        leftIcon={<ScanText className="h-3.5 w-3.5" />}
                      >
                        重 OCR
                      </Button>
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
        step="04"
        title="风格与模板"
        icon={<Palette className="h-4 w-4" />}
        badge={<Badge tone="muted">固定模板</Badge>}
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
          <span>Songti SC Black</span>
          <span>#3B2A1E</span>
        </div>
        <details className="rdx-details">
          <summary>风格提示词（可编辑）</summary>
          <div className="rdx-style-box">
            <Textarea
              rows={7}
              value={s.draft.stylePrompt}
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
                恢复默认复古图鉴风格
              </Button>
            </div>
          </div>
        </details>
      </SectionCard>

      <SectionCard
        step="05"
        title="生成"
        icon={<Play className="h-4 w-4" />}
        badge={
          <Badge
            tone={s.generating ? 'info' : failedCount > 0 ? 'danger' : composedIndexes.length > 0 ? 'success' : 'muted'}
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
                  onClick={() => void s.generatePanels()}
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
                已选 {selected.length} / {copy.length} 张，共 {selected.length * 2} 格；单格 1536×1024，2 并发。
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
                const mid = s.panels[topKey] || s.panels[bottomKey] || s.sourceImages[item.index]
                const isSelected = selected.includes(item.index)
                return (
                  <article key={item.index} className={cn('rdx-gen-card', !isSelected && 'rdx-dim')}>
                    <button
                      type="button"
                      className="rdx-gen-preview"
                      aria-label={`查看第 ${item.index + 1} 张`}
                      onClick={() => (composed ? openComposed(item.index) : openSource(item.index))}
                    >
                      {mid ? <img src={composed || mid} alt={`第 ${item.index + 1} 张`} /> : <span>无图</span>}
                      <span className="rdx-index-badge">#{item.index + 1}</span>
                      {composed ? <span className="rdx-done-badge">已合成</span> : null}
                    </button>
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
        step="06"
        title="质检"
        icon={<ShieldCheck className="h-4 w-4" />}
        badge={
          <Badge tone={composedIndexes.length > 0 ? 'success' : 'muted'}>
            {composedIndexes.length > 0 ? `${composedIndexes.length} 张待检` : '待合成'}
          </Badge>
        }
        actions={
          composedIndexes.length > 0 ? (
            <Button
              size="sm"
              variant="secondary"
              loading={s.composing}
              onClick={() => void s.composeAll()}
              leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
            >
              全部重新合成
            </Button>
          ) : null
        }
      >
        {composedIndexes.length === 0 ? (
          <p className="rdx-empty">两格都生成后会自动合成；改过文案或简述后点「全部重新合成」刷新标题与 QA。</p>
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
                    <th>问题</th>
                  </tr>
                </thead>
                <tbody>
                  {composedIndexes.map((index) => {
                    const qa = s.composedQa[index]
                    if (!qa) {
                      return (
                        <tr key={index}>
                          <td>#{index + 1}</td>
                          <td>—</td>
                          <td>—</td>
                          <td>—</td>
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
            </div>
          </>
        )}
      </SectionCard>

      <SectionCard
        step="07"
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
            <b>images/</b> 01.png … 成图（1080×1408）
          </div>
          <div>
            <b>preview/</b> contact.jpg 预览拼图
          </div>
          <div>
            <b>reports/</b> source-analysis.md · qa-report.md · copy.md · generation-record.md
          </div>
          <div>
            <b>prompts/</b> style.txt · NN_top.txt · NN_bottom.txt
          </div>
          <div>
            <b>specs/</b> layout-spec.json
          </div>
          <div>
            <b>manifest.json</b> 文件清单与警告
          </div>
        </div>
      </SectionCard>
    </section>
  )
}
