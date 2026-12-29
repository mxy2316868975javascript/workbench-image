import { Plus, RefreshCw, Sparkles, Square, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Button, Input, Modal, Select, Textarea } from '@/components/ui'
import { cn } from '@/lib/cn'
import { messageOf } from '@/lib/errors'
import {
  ARTICLE_DEFAULT_CARDS,
  ARTICLE_LAYOUT_LABELS,
  ARTICLE_LAYOUTS,
  ARTICLE_MAX_CARDS,
  ARTICLE_MIN_CARDS,
  type ArticleItem,
  type ArticleLayout,
  type ArticlePlan,
  clampArticleCardCount,
  cleanCoverTitle,
  formatArticlePlanToCopy,
  generateArticleCopy,
} from '@/lib/redraw/article-copy'
import type { RedrawCopyItem } from '@/lib/redraw/draft'
import { REDRAW_COPY_BOTTOM_MAX, REDRAW_COPY_TOP_MAX } from '@/lib/redraw/source-copy'
import { coverTitleLineCount, estimateTitleLineCount, REDRAW_COVER, validateCoverTitle } from '@/lib/redraw/template'

interface ArticleCopyDialogProps {
  open: boolean
  onClose: () => void
  characterContext?: string
  onConfirm: (input: { question: string; copies: RedrawCopyItem[] }) => Promise<string | null>
}

type LayoutChoice = 'auto' | ArticleLayout
type RunMode = 'draft' | 'rewrite'

const CARD_COUNT_OPTIONS = Array.from(
  { length: ARTICLE_MAX_CARDS - ARTICLE_MIN_CARDS + 1 },
  (_, index) => ARTICLE_MIN_CARDS + index,
)

export function ArticleCopyDialog({ open, onClose, characterContext, onConfirm }: ArticleCopyDialogProps) {
  const [rawInput, setRawInput] = useState('')
  const [layoutChoice, setLayoutChoice] = useState<LayoutChoice>('auto')
  const [count, setCount] = useState(ARTICLE_DEFAULT_CARDS)
  const [plan, setPlan] = useState<ArticlePlan | null>(null)
  const [feedback, setFeedback] = useState('')
  const [excludedCards, setExcludedCards] = useState<Set<number>>(new Set())
  const [runMode, setRunMode] = useState<RunMode | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const controllerRef = useRef<AbortController | null>(null)
  const running = runMode !== null

  useEffect(() => {
    setRawInput('')
    setLayoutChoice('auto')
    setCount(ARTICLE_DEFAULT_CARDS)
    setPlan(null)
    setFeedback('')
    setExcludedCards(new Set())
    setRunMode(null)
    setConfirming(false)
    setError(null)
    if (!open) {
      controllerRef.current?.abort()
      controllerRef.current = null
      return
    }
    return () => {
      controllerRef.current?.abort()
      controllerRef.current = null
    }
  }, [open])

  const coverTitle = useMemo(() => cleanCoverTitle(rawInput), [rawInput])
  const coverIssues = useMemo(() => (rawInput.trim() ? validateCoverTitle(coverTitle) : []), [coverTitle, rawInput])
  const coverLines = coverTitle ? coverTitleLineCount(coverTitle) : 0
  const formatted = useMemo(() => (plan ? formatArticlePlanToCopy(plan) : { copies: [], issues: [] }), [plan])
  const selectedCopies = formatted.copies.filter((copy) => !excludedCards.has(copy.index))
  const selectedIssues = formatted.issues.filter((issue) => !excludedCards.has(issue.cardIndex))
  const canGenerate = Boolean(coverTitle) && coverIssues.length === 0 && !running && !confirming
  const canConfirm =
    selectedCopies.length > 0 && selectedIssues.length === 0 && !running && !confirming && coverIssues.length === 0

  function stop() {
    controllerRef.current?.abort()
    controllerRef.current = null
    setRunMode(null)
  }

  function handleClose() {
    if (confirming) return
    stop()
    onClose()
  }

  async function runPlan(mode: RunMode) {
    if (!coverTitle) {
      setError('请输入一句话或问题')
      return
    }
    if (coverIssues.length > 0) {
      setError(coverIssues[0] ?? '封面标题不符合模板要求')
      return
    }
    if (mode === 'rewrite') {
      if (!plan || plan.items.length === 0) {
        setError('还没有可重写的内容')
        return
      }
      if (!feedback.trim()) {
        setError('请填写修改意见')
        return
      }
    }
    controllerRef.current?.abort()
    const controller = new AbortController()
    controllerRef.current = controller
    setRunMode(mode)
    setError(null)
    try {
      const result = await generateArticleCopy({
        input: rawInput,
        layout: mode === 'rewrite' ? plan?.layout : layoutChoice === 'auto' ? null : layoutChoice,
        count: mode === 'rewrite' ? Math.max(1, formatted.copies.length) : count,
        character: characterContext?.trim() || undefined,
        feedback: mode === 'rewrite' ? feedback.trim() : undefined,
        current: mode === 'rewrite' ? plan : undefined,
        signal: controller.signal,
      })
      if (controller.signal.aborted) return
      setPlan(result)
      setExcludedCards(new Set())
      setFeedback('')
    } catch (cause) {
      if (!controller.signal.aborted) setError(messageOf(cause))
    } finally {
      if (controllerRef.current === controller) {
        controllerRef.current = null
        setRunMode(null)
      }
    }
  }

  function updateItem(index: number, field: 'title' | 'comment', value: string) {
    setPlan((previous) =>
      previous
        ? {
            ...previous,
            items: previous.items.map((item, itemIndex) =>
              itemIndex === index
                ? {
                    ...item,
                    title: field === 'title' ? value : item.title,
                    comment: field === 'comment' ? value : item.comment,
                  }
                : item,
            ),
          }
        : previous,
    )
  }

  function removeItem(index: number) {
    setPlan((previous) =>
      previous ? { ...previous, items: previous.items.filter((_, itemIndex) => itemIndex !== index) } : previous,
    )
    setExcludedCards(new Set())
  }

  function addItem() {
    if (!plan) return
    const needsComment = plan.layout !== 'double-items'
    const maxItems =
      plan.layout === 'double-items' || plan.layout === 'contrast' ? ARTICLE_MAX_CARDS * 2 : ARTICLE_MAX_CARDS
    if (plan.items.length >= maxItems) return
    const nextItem: ArticleItem = needsComment ? { title: '', comment: '' } : { title: '' }
    setPlan({ ...plan, items: [...plan.items, nextItem] })
    setExcludedCards(new Set())
  }

  function toggleCard(index: number) {
    setExcludedCards((previous) => {
      const next = new Set(previous)
      if (next.has(index)) next.delete(index)
      else next.add(index)
      return next
    })
  }

  function selectAllCards() {
    setExcludedCards(new Set())
  }

  function clearAllCards() {
    setExcludedCards(new Set(formatted.copies.map((copy) => copy.index)))
  }

  async function handleConfirm() {
    if (!canConfirm) return
    setConfirming(true)
    setError(null)
    try {
      const failure = await onConfirm({ question: coverTitle, copies: selectedCopies })
      if (failure) {
        setError(failure)
        return
      }
      onClose()
    } catch (cause) {
      setError(messageOf(cause))
    } finally {
      setConfirming(false)
    }
  }

  const needsComment = plan?.layout !== 'double-items'
  const currentMaxItems =
    plan && (plan.layout === 'double-items' || plan.layout === 'contrast') ? ARTICLE_MAX_CARDS * 2 : ARTICLE_MAX_CARDS

  return (
    <Modal
      open={open}
      title="一句话起稿"
      description={`输入一句话或问题，自动清理并锁定为封面标题，再按版式生成系列双格文案（默认 ${ARTICLE_DEFAULT_CARDS} 张图）。`}
      onClose={handleClose}
      closeDisabled={confirming}
      widthClassName="max-w-3xl"
      footer={
        <>
          <Button variant="secondary" onClick={handleClose} disabled={confirming}>
            取消
          </Button>
          <Button
            variant="primary"
            loading={confirming}
            disabled={!canConfirm}
            leftIcon={<Sparkles className="h-3.5 w-3.5" />}
            onClick={() => void handleConfirm()}
          >
            确认填入工作流{selectedCopies.length > 0 ? `（${selectedCopies.length} 张）` : ''}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div>
          <label htmlFor="rdx-article-input" className="mb-1.5 block text-xs font-medium text-ink-2">
            一句话或问题
          </label>
          <Textarea
            id="rdx-article-input"
            data-dialog-initial-focus
            rows={2}
            value={rawInput}
            onChange={(event) => setRawInput(event.target.value)}
            placeholder="例如：盘点那些一年一度的网红美食，你吃过几个？"
            disabled={running || confirming}
          />
          <div className="mt-2 flex flex-wrap items-end gap-2">
            <div className="w-28 shrink-0">
              <label htmlFor="rdx-article-count" className="mb-1 block text-[11px] text-ink-3">
                图片张数（1–{ARTICLE_MAX_CARDS}）
              </label>
              <Select
                id="rdx-article-count"
                value={String(count)}
                disabled={running || confirming}
                onChange={(event) => setCount(clampArticleCardCount(event.target.value))}
              >
                {CARD_COUNT_OPTIONS.map((value) => (
                  <option key={value} value={value}>
                    {value} 张
                  </option>
                ))}
              </Select>
            </div>
            <div className="min-w-36 flex-1">
              <label htmlFor="rdx-article-layout" className="mb-1 block text-[11px] text-ink-3">
                版式
              </label>
              <Select
                id="rdx-article-layout"
                value={layoutChoice}
                disabled={running || confirming}
                onChange={(event) => setLayoutChoice(event.target.value as LayoutChoice)}
              >
                <option value="auto">自动识别</option>
                {ARTICLE_LAYOUTS.map((layout) => (
                  <option key={layout} value={layout}>
                    {ARTICLE_LAYOUT_LABELS[layout]}
                  </option>
                ))}
              </Select>
            </div>
            <div className="ml-auto">
              {runMode === 'draft' ? (
                <Button size="sm" variant="secondary" onClick={stop} leftIcon={<Square className="h-3.5 w-3.5" />}>
                  停止
                </Button>
              ) : (
                <Button
                  size="sm"
                  variant="primary"
                  disabled={!canGenerate}
                  leftIcon={<Sparkles className="h-3.5 w-3.5" />}
                  onClick={() => void runPlan('draft')}
                >
                  {plan ? '重新生成' : '生成文案'}
                </Button>
              )}
            </div>
          </div>
          <p className="mt-1 text-[11px] text-ink-3">
            张数与版式修改后点「{plan ? '重新生成' : '生成文案'}」生效；题目自带数量（如 16
            部、十二个月）时按题目数量生成。
          </p>
        </div>

        {rawInput.trim() ? (
          <div className="rounded-xl border border-line bg-subtle/30 p-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <span className="text-[11px] text-ink-3">封面标题（锁定为输入原句）</span>
                <p className="mt-1 break-words text-xs font-medium text-ink">{coverTitle || '（清理后为空）'}</p>
              </div>
              <span className={cn('shrink-0 text-[11px]', coverIssues.length > 0 ? 'text-danger' : 'text-ink-3')}>
                {coverLines}/{REDRAW_COVER.title.maxLines} 行
              </span>
            </div>
            {coverIssues.length > 0 ? (
              <p className="mt-1 text-[11px] text-danger" role="alert">
                {coverIssues[0]}
              </p>
            ) : (
              <p className="mt-1 text-[11px] text-ink-3">
                自动去掉分享链接、复制引导语、#话题和 emoji，保留原文标点与数字。
              </p>
            )}
          </div>
        ) : null}

        {plan?.clarification ? (
          <div className="rounded-xl border border-line bg-subtle/30 p-3 text-xs text-ink-2" role="status">
            <b className="text-ink">需要补充</b>
            <p className="mt-1">{plan.clarification}</p>
          </div>
        ) : null}

        {plan && plan.items.length > 0 ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-semibold text-ink">
                  内容规划（{ARTICLE_LAYOUT_LABELS[plan.layout]} · {plan.items.length} 条）
                </h3>
                <p className="mt-0.5 text-[11px] text-ink-3">
                  {plan.layout === 'double-items'
                    ? `相邻两条配成一张图，${plan.prefixMode === 'number' ? '编号由程序自动加' : '标题内可写时间/序号前缀'}。`
                    : plan.layout === 'contrast'
                      ? '相邻两条对照概念配成一张图，每格显示为「概念=解释」。'
                      : plan.layout === 'item-comment'
                        ? '一条目一张图：上格标题 + 下格点评。'
                        : '一条目一张图：上格观点 + 下格解释或承接。'}
                </p>
              </div>
              <Button
                size="sm"
                variant="secondary"
                disabled={running || confirming || plan.items.length >= currentMaxItems}
                leftIcon={<Plus className="h-3.5 w-3.5" />}
                onClick={addItem}
              >
                添加一条
              </Button>
            </div>

            <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
              {plan.items.map((item, index) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: 编辑时按条目顺序稳定，删除后由受控值重排
                <div key={index} className="rounded-xl border border-line bg-subtle/20 p-2.5">
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-ink-3">
                      {plan.layout === 'double-items' || plan.layout === 'contrast'
                        ? `条目 ${index + 1}`
                        : `第 ${index + 1} 张`}
                    </span>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={running || confirming}
                      leftIcon={<Trash2 className="h-3.5 w-3.5" />}
                      onClick={() => removeItem(index)}
                    >
                      删除
                    </Button>
                  </div>
                  <div className={cn('grid gap-2', needsComment && 'sm:grid-cols-2')}>
                    <div>
                      <label htmlFor={`rdx-article-item-${index}-title`} className="mb-1 block text-[11px] text-ink-3">
                        {plan.layout === 'viewpoint' ? '上格观点' : '条目标题'}
                      </label>
                      <Input
                        id={`rdx-article-item-${index}-title`}
                        value={item.title}
                        disabled={running || confirming}
                        placeholder={plan.layout === 'double-items' ? '例如：一月吃车厘子' : '例如：2018 脏脏包'}
                        onChange={(event) => updateItem(index, 'title', event.target.value)}
                      />
                    </div>
                    {needsComment ? (
                      <div>
                        <label
                          htmlFor={`rdx-article-item-${index}-comment`}
                          className="mb-1 block text-[11px] text-ink-3"
                        >
                          {plan.layout === 'contrast'
                            ? '解释（显示为 概念=解释）'
                            : plan.layout === 'viewpoint'
                              ? '下格承接'
                              : '下格点评'}
                        </label>
                        <Input
                          id={`rdx-article-item-${index}-comment`}
                          value={item.comment ?? ''}
                          disabled={running || confirming}
                          placeholder={plan.layout === 'contrast' ? '例如：正在找屎吃' : '例如：排队抢、吃完满脸可可粉'}
                          onChange={(event) => updateItem(index, 'comment', event.target.value)}
                        />
                      </div>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>

            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-semibold text-ink">
                  双格预览（{formatted.copies.length} 张图 · 已选 {selectedCopies.length} 张）
                </h3>
                <div className="flex items-center gap-1">
                  <Button size="sm" variant="ghost" disabled={running || confirming} onClick={selectAllCards}>
                    全选
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={running || confirming || selectedCopies.length === 0}
                    onClick={clearAllCards}
                  >
                    清空
                  </Button>
                </div>
              </div>
              {formatted.copies.length === 0 ? (
                <p className="rdx-hint">还没有可用的完整条目，至少填写一条标题{needsComment ? '和对应内容' : ''}。</p>
              ) : (
                <div className="max-h-80 space-y-2 overflow-y-auto pr-1">
                  {formatted.copies.map((copy) => {
                    const checked = !excludedCards.has(copy.index)
                    const cardIssues = formatted.issues.filter((issue) => issue.cardIndex === copy.index)
                    return (
                      <div
                        key={copy.index}
                        className={cn(
                          'rounded-xl border p-2.5 transition-colors',
                          checked ? 'border-accent/30 bg-accent/5' : 'border-line bg-subtle/20 opacity-70',
                        )}
                      >
                        <div className="mb-1.5 flex items-center justify-between gap-2">
                          <label className="flex cursor-pointer items-center gap-2 text-[11px] font-medium text-ink-2">
                            <input
                              type="checkbox"
                              className="h-3.5 w-3.5 cursor-pointer accent-current"
                              checked={checked}
                              disabled={running || confirming}
                              onChange={() => toggleCard(copy.index)}
                            />
                            图 {copy.index + 1}
                          </label>
                          {cardIssues.length > 0 ? (
                            <span className="text-[11px] text-danger">需修正 {cardIssues.length} 处</span>
                          ) : null}
                        </div>
                        <div className="grid gap-2 sm:grid-cols-2">
                          {(['top', 'bottom'] as const).map((panel) => {
                            const text = copy[panel]
                            const limit = panel === 'top' ? REDRAW_COPY_TOP_MAX : REDRAW_COPY_BOTTOM_MAX
                            const countChars = Array.from(text).length
                            const lines = text.trim() ? estimateTitleLineCount(text) : 0
                            const panelIssues = cardIssues.filter((issue) => issue.panel === panel)
                            return (
                              <div
                                key={panel}
                                className={cn(
                                  'rounded-lg border px-2.5 py-2',
                                  panelIssues.length > 0 ? 'border-danger/40 bg-danger/5' : 'border-line bg-bg/40',
                                )}
                              >
                                <div className="flex items-center justify-between gap-2 text-[11px] text-ink-3">
                                  <span>{panel === 'top' ? '上格' : '下格'}</span>
                                  <span className={cn(panelIssues.length > 0 && 'text-danger')}>
                                    {countChars}/{limit} 字 · {lines}/2 行
                                  </span>
                                </div>
                                <p className="mt-1 break-words text-xs text-ink">{text || '（空）'}</p>
                                {panelIssues.map((issue) => (
                                  <p key={issue.message} className="mt-1 text-[11px] text-danger">
                                    {issue.message}
                                  </p>
                                ))}
                              </div>
                            )
                          })}
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>

            <div>
              <label htmlFor="rdx-article-feedback" className="mb-1.5 block text-xs font-medium text-ink-2">
                修改意见
              </label>
              <Textarea
                id="rdx-article-feedback"
                rows={2}
                value={feedback}
                onChange={(event) => setFeedback(event.target.value)}
                placeholder="例如：更口语一点、第 2 条换成 XX 主题、把标题再缩短"
                disabled={running || confirming || !plan}
              />
              <div className="mt-2 flex items-center justify-end gap-2">
                {runMode === 'rewrite' ? (
                  <Button size="sm" variant="secondary" onClick={stop} leftIcon={<Square className="h-3.5 w-3.5" />}>
                    停止
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={running || confirming || !plan || !feedback.trim()}
                    leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
                    onClick={() => void runPlan('rewrite')}
                  >
                    按意见重写
                  </Button>
                )}
              </div>
            </div>
          </div>
        ) : null}

        {error ? (
          <div className="rdx-error" role="alert">
            <span className="min-w-0 flex-1">{error}</span>
          </div>
        ) : null}
      </div>
    </Modal>
  )
}
