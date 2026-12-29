import { RefreshCw, Sparkles, Square, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Button, Modal, Textarea } from '@/components/ui'
import { cn } from '@/lib/cn'
import { messageOf } from '@/lib/errors'
import { generateQuestionCopy, QUESTION_MAX_PAIRS, type QuestionCopyPair } from '@/lib/redraw/question'
import { REDRAW_COPY_BOTTOM_MAX, REDRAW_COPY_TOP_MAX } from '@/lib/redraw/source-copy'

interface QuestionDraftDialogProps {
  open: boolean
  onClose: () => void
  characterContext?: string
  onConfirm: (input: { question: string; pairs: QuestionCopyPair[] }) => Promise<string | null>
}

type RunMode = 'draft' | 'answer' | 'rewrite'

interface EditablePair extends QuestionCopyPair {
  id: string
  selected: boolean
}

let pairSeed = 0

function toEditablePairs(list: QuestionCopyPair[], selected = false): EditablePair[] {
  return list.map((pair) => {
    pairSeed += 1
    return { ...pair, id: `question-pair-${pairSeed}`, selected }
  })
}

export function QuestionDraftDialog({ open, onClose, characterContext, onConfirm }: QuestionDraftDialogProps) {
  const [question, setQuestion] = useState('')
  const [answer, setAnswer] = useState('')
  const [pairs, setPairs] = useState<EditablePair[]>([])
  const [feedback, setFeedback] = useState('')
  const [runMode, setRunMode] = useState<RunMode | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const controllerRef = useRef<AbortController | null>(null)
  const running = runMode !== null
  const selectedPairs = pairs.filter((pair) => pair.selected)
  const selectedCount = selectedPairs.length
  const incomplete = selectedPairs.some((pair) => !pair.top.trim() || !pair.bottom.trim())
  const canConfirm = selectedCount > 0 && !incomplete && !running && !confirming
  const hasAnswer = answer.trim().length > 0

  useEffect(() => {
    setQuestion('')
    setAnswer('')
    setPairs([])
    setFeedback('')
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

  async function run(mode: RunMode) {
    const trimmedQuestion = question.trim()
    if (!trimmedQuestion) {
      setError('请输入提问或主题')
      return
    }
    const trimmedAnswer = answer.trim()
    if (mode !== 'draft' && !trimmedAnswer) {
      setError('请先填写或确认答案')
      return
    }
    const useFeedback = mode === 'rewrite' ? feedback.trim() : ''
    const selected = pairs.filter((pair) => pair.selected)
    const selectedInput = selected
      .map((pair) => ({ top: pair.top.trim(), bottom: pair.bottom.trim() }))
      .filter((pair) => pair.top && pair.bottom)
    if (mode === 'rewrite') {
      if (selected.length === 0) {
        setError('先勾选要修改的双格')
        return
      }
      if (!useFeedback) {
        setError('请填写修改意见')
        return
      }
      if (selectedInput.length === 0 || selectedInput.length !== selected.length) {
        setError('已选的双格需要同时填写上格和下格')
        return
      }
    }
    controllerRef.current?.abort()
    const controller = new AbortController()
    controllerRef.current = controller
    setRunMode(mode)
    setError(null)
    try {
      const result = await generateQuestionCopy({
        question: trimmedQuestion,
        answer: mode === 'draft' ? undefined : trimmedAnswer,
        character: characterContext?.trim() || undefined,
        current: mode === 'rewrite' ? selectedInput : undefined,
        feedback: mode === 'rewrite' ? useFeedback : undefined,
        signal: controller.signal,
      })
      if (controller.signal.aborted) return
      if (mode === 'draft') {
        setAnswer(result.answer)
        setPairs(toEditablePairs(result.pairs))
        setFeedback('')
        return
      }
      if (mode === 'answer') {
        setPairs(toEditablePairs(result.pairs))
        setFeedback('')
        return
      }
      const revised = toEditablePairs(result.pairs, true)
      setPairs((previous) => {
        let cursor = 0
        const next = previous.map((pair) => {
          if (!pair.selected) return pair
          const replacement = revised[cursor]
          cursor += 1
          return replacement ?? pair
        })
        if (cursor < revised.length) {
          const room = Math.max(0, QUESTION_MAX_PAIRS - next.length)
          next.push(...revised.slice(cursor, cursor + room))
        }
        return next
      })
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

  function togglePair(id: string) {
    setPairs((previous) => previous.map((pair) => (pair.id === id ? { ...pair, selected: !pair.selected } : pair)))
  }

  function selectAll() {
    setPairs((previous) => previous.map((pair) => ({ ...pair, selected: true })))
  }

  function clearSelection() {
    setPairs((previous) => previous.map((pair) => ({ ...pair, selected: false })))
  }

  function updatePair(id: string, panel: 'top' | 'bottom', value: string) {
    setPairs((previous) =>
      previous.map((pair) =>
        pair.id === id
          ? {
              ...pair,
              top: panel === 'top' ? value : pair.top,
              bottom: panel === 'bottom' ? value : pair.bottom,
            }
          : pair,
      ),
    )
  }

  async function handleConfirm() {
    if (!canConfirm) return
    const cleaned = selectedPairs
      .map((pair) => ({ top: pair.top.trim(), bottom: pair.bottom.trim() }))
      .filter((pair) => pair.top && pair.bottom)
    if (cleaned.length === 0) {
      setError(selectedPairs.length > 0 ? '已选的双格需要同时填写上格和下格' : '请至少勾选一组双格')
      return
    }
    setConfirming(true)
    setError(null)
    try {
      const failure = await onConfirm({ question: question.trim(), pairs: cleaned })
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

  return (
    <Modal
      open={open}
      title="提问起稿"
      description={`先给出可核对的正确答案，再基于答案生成 ${QUESTION_MAX_PAIRS} 组双格候选；勾选要用的组后确认新建工作流，不覆盖当前任务。`}
      onClose={handleClose}
      closeDisabled={confirming}
      widthClassName="max-w-2xl"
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
            确认填入工作流{selectedCount > 0 ? `（${selectedCount} 组）` : ''}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div>
          <label htmlFor="rdx-question-input" className="mb-1.5 block text-xs font-medium text-ink-2">
            提问或主题
          </label>
          <Textarea
            id="rdx-question-input"
            data-dialog-initial-focus
            rows={2}
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            placeholder="例如：我的家乡苏州在古代叫什么名字？ / 为什么越睡越累？"
            disabled={running || confirming}
          />
          <div className="mt-2 flex items-center justify-between gap-3">
            <span className="text-[11px] text-ink-3">
              先确定答案是否正确，再生成 {QUESTION_MAX_PAIRS} 组双格候选；确认后新建工作流，不覆盖当前任务。
            </span>
            {runMode === 'draft' ? (
              <Button size="sm" variant="secondary" onClick={stop} leftIcon={<Square className="h-3.5 w-3.5" />}>
                停止
              </Button>
            ) : (
              <Button
                size="sm"
                variant="primary"
                disabled={!question.trim() || running || confirming}
                leftIcon={<Sparkles className="h-3.5 w-3.5" />}
                onClick={() => void run('draft')}
              >
                {hasAnswer || pairs.length > 0 ? '重新回答并生成' : '生成初稿'}
              </Button>
            )}
          </div>
        </div>

        {hasAnswer || pairs.length > 0 ? (
          <div>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <label htmlFor="rdx-question-answer" className="text-xs font-medium text-ink-2">
                答案（先核对，可修改）
              </label>
              {runMode === 'answer' ? (
                <Button size="sm" variant="secondary" onClick={stop} leftIcon={<Square className="h-3.5 w-3.5" />}>
                  停止
                </Button>
              ) : (
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={!hasAnswer || running || confirming}
                  leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
                  onClick={() => void run('answer')}
                >
                  {pairs.length > 0 ? `按答案重新生成 ${QUESTION_MAX_PAIRS} 组` : `按答案生成 ${QUESTION_MAX_PAIRS} 组`}
                </Button>
              )}
            </div>
            <Textarea
              id="rdx-question-answer"
              rows={3}
              value={answer}
              onChange={(event) => setAnswer(event.target.value)}
              placeholder="模型会先给出可直接核对的答案；你也可以在这里手动修改"
              disabled={running || confirming}
            />
            <p className="mt-1 text-[11px] text-ink-3">
              事实题给唯一正确答案，清单/建议类问题用 1、2、3…
              分点；所有双格候选都以这个答案为准，修改答案后可点右侧按钮重写候选。
            </p>
          </div>
        ) : null}

        {hasAnswer && pairs.length === 0 ? (
          <p className="rdx-hint">
            当前没有双格候选：如果答案提示信息不足，请补充提问后点「重新回答并生成」，或直接修改答案后点「按答案生成{' '}
            {QUESTION_MAX_PAIRS} 组」。
          </p>
        ) : null}

        {pairs.length > 0 ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 className="text-xs font-semibold text-ink">候选双格（{pairs.length} 组）</h3>
                <p className="mt-0.5 text-[11px] text-ink-3">
                  事实题是同一答案的不同表达，清单题对应不同分点；请核对事实与措辞，勾选要填入工作流的组，可多选。
                </p>
              </div>
              <div className="flex items-center gap-1">
                <Button size="sm" variant="ghost" disabled={running || confirming} onClick={selectAll}>
                  全选
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={running || confirming || selectedCount === 0}
                  onClick={clearSelection}
                >
                  清空
                </Button>
              </div>
            </div>

            <div className="max-h-72 space-y-1.5 overflow-y-auto rounded-xl border border-line bg-subtle/20 p-2">
              {pairs.map((pair, index) => (
                <label
                  key={pair.id}
                  className={cn(
                    'flex cursor-pointer items-start gap-2 rounded-lg border px-2 py-1.5 transition-colors',
                    pair.selected ? 'border-accent/40 bg-accent/5' : 'border-transparent hover:bg-hover',
                  )}
                >
                  <input
                    type="checkbox"
                    className="mt-0.5 h-3.5 w-3.5 shrink-0 cursor-pointer accent-current"
                    checked={pair.selected}
                    disabled={running || confirming}
                    onChange={() => togglePair(pair.id)}
                  />
                  <span className="w-6 shrink-0 pt-0.5 text-[11px] text-ink-3">#{index + 1}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-xs text-ink">{pair.top || '（上格为空）'}</span>
                    <span className="block text-[11px] text-ink-2">{pair.bottom || '（下格为空）'}</span>
                  </span>
                </label>
              ))}
            </div>

            {selectedCount > 0 ? (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold text-ink">已选 {selectedCount} 组（可修改）</h3>
                  {incomplete ? <span className="text-[11px] text-danger">已选组需要同时填写上格和下格</span> : null}
                </div>
                <div className="space-y-3">
                  {selectedPairs.map((pair, index) => (
                    <div key={pair.id} className="rounded-xl border border-line bg-subtle/30 p-3">
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <span className="text-[11px] font-medium text-ink-2">已选第 {index + 1} 组</span>
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={running || confirming}
                          leftIcon={<Trash2 className="h-3.5 w-3.5" />}
                          onClick={() => togglePair(pair.id)}
                        >
                          取消选择
                        </Button>
                      </div>
                      <div className="grid gap-3 sm:grid-cols-2">
                        {(['top', 'bottom'] as const).map((panel) => {
                          const label = panel === 'top' ? '上格' : '下格'
                          const value = pair[panel]
                          const limit = panel === 'top' ? REDRAW_COPY_TOP_MAX : REDRAW_COPY_BOTTOM_MAX
                          const count = Array.from(value).length
                          const inputId = `rdx-question-${pair.id}-${panel}`
                          return (
                            <label key={panel} htmlFor={inputId} className="block">
                              <span className="mb-1 flex items-center justify-between text-[11px] text-ink-3">
                                <span>{label}</span>
                                <span className={cn(count > limit && 'text-danger')}>
                                  {count}/{limit}
                                </span>
                              </span>
                              <Textarea
                                id={inputId}
                                rows={2}
                                value={value}
                                onChange={(event) => updatePair(pair.id, panel, event.target.value)}
                                disabled={running || confirming}
                              />
                            </label>
                          )
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <p className="text-[11px] text-ink-3">
                在上方候选列表勾选要使用的双格组，可多选；勾选后可继续修改并重写。
              </p>
            )}

            <div>
              <label htmlFor="rdx-question-feedback" className="mb-1.5 block text-xs font-medium text-ink-2">
                修改意见（针对已选组）
              </label>
              <Textarea
                id="rdx-question-feedback"
                rows={2}
                value={feedback}
                onChange={(event) => setFeedback(event.target.value)}
                placeholder={
                  selectedCount > 0
                    ? '例如：上格再短一点、语气更口语、下格换成行动建议'
                    : '先在上方勾选要修改的双格，再填写修改意见'
                }
                disabled={running || confirming || selectedCount === 0}
              />
              <div className="mt-2 flex items-center justify-between gap-2">
                <span className="text-[11px] text-ink-3">
                  {selectedCount > 0
                    ? `将按同一答案重写已选的 ${selectedCount} 组，组数保持不变。`
                    : '勾选候选后可按意见重写。'}
                </span>
                {runMode === 'rewrite' ? (
                  <Button size="sm" variant="secondary" onClick={stop} leftIcon={<Square className="h-3.5 w-3.5" />}>
                    停止
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={running || confirming || selectedCount === 0 || incomplete || !feedback.trim()}
                    leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
                    onClick={() => void run('rewrite')}
                  >
                    按意见重写已选{selectedCount > 0 ? `（${selectedCount}）` : ''}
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
