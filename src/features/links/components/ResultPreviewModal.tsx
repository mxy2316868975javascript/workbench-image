import { Check, Copy } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Button, EmptyState, Modal } from '@/components/ui'
import { copyText } from '@/lib/clipboard'
import { cn } from '@/lib/cn'
import {
  buildCategoryMarkdown,
  buildJokeMarkdown,
  buildJson,
  buildMarkdown,
  buildOverviewMarkdown,
  buildTopCommentsMarkdown,
} from '@/lib/link/preview'
import type { LinkDraft } from '@/lib/link/types'
import { useAppStore } from '@/store/appStore'
import { AnalysisPanels } from './AnalysisPanels'
import { CommentTable } from './CommentTable'
import { SourceCard } from './SourceCard'

type Tab = 'overview' | 'analysis' | 'comments' | 'copy'

const TABS: Array<{ key: Tab; label: string }> = [
  { key: 'overview', label: '概览' },
  { key: 'analysis', label: '分析' },
  { key: 'comments', label: '评论' },
  { key: 'copy', label: '复制' },
]

export interface ResultPreviewModalProps {
  open: boolean
  draft: LinkDraft
  onClose: () => void
}

export function ResultPreviewModal({ open, draft, onClose }: ResultPreviewModalProps) {
  const [tab, setTab] = useState<Tab>('overview')
  const [copied, setCopied] = useState<string | null>(null)
  const timerRef = useRef<number | null>(null)
  const markdownRef = useRef<HTMLPreElement | null>(null)
  const jsonRef = useRef<HTMLPreElement | null>(null)
  const pushToast = useAppStore((state) => state.pushToast)

  const markdown = useMemo(() => buildMarkdown(draft), [draft])
  const json = useMemo(() => buildJson(draft), [draft])
  const overview = useMemo(() => buildOverviewMarkdown(draft), [draft])
  const jokes = useMemo(() => buildJokeMarkdown(draft.analysis), [draft.analysis])
  const categories = useMemo(() => buildCategoryMarkdown(draft.analysis), [draft.analysis])
  const topComments = useMemo(() => buildTopCommentsMarkdown(draft), [draft])

  useEffect(
    () => () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current)
    },
    [],
  )

  const copy = async (key: string, text: string, label: string) => {
    const ok = await copyText(text)
    if (!ok) {
      pushToast('error', '剪贴板不可用：到「复制」标签点「全选」，再按 Cmd/Ctrl+C')
      return
    }
    setCopied(key)
    if (timerRef.current !== null) window.clearTimeout(timerRef.current)
    timerRef.current = window.setTimeout(() => setCopied(null), 1600)
    pushToast('success', `已复制${label}`)
  }

  const selectAll = (element: HTMLElement | null, label: string) => {
    if (!element) return
    const range = document.createRange()
    range.selectNodeContents(element)
    const selection = window.getSelection()
    selection?.removeAllRanges()
    selection?.addRange(range)
    pushToast('success', `已全选${label}，按 Cmd/Ctrl+C 复制`)
  }

  const copyIcon = (key: string) =>
    copied === key ? <Check className="h-3.5 w-3.5 text-success" /> : <Copy className="h-3.5 w-3.5" />

  return (
    <Modal
      open={open}
      title="结果预览"
      description="确认后的结构化结果；按分区查看或复制，不会下载文件。"
      onClose={onClose}
      widthClassName="max-w-5xl"
      footer={
        <Button size="sm" variant="secondary" onClick={onClose}>
          关闭
        </Button>
      }
    >
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="primary"
            leftIcon={copyIcon('markdown')}
            onClick={() => void copy('markdown', markdown, ' Markdown')}
          >
            {copied === 'markdown' ? '已复制 Markdown' : '复制 Markdown'}
          </Button>
          <Button
            size="sm"
            variant="secondary"
            leftIcon={copyIcon('json')}
            onClick={() => void copy('json', json, ' JSON')}
          >
            {copied === 'json' ? '已复制 JSON' : '复制 JSON'}
          </Button>
          <span className="text-[10px] text-ink-3">
            {draft.comments.length} 条评论 · {draft.analysis?.jokePairs.length ?? 0} 组笑点
          </span>
        </div>

        <div className="flex flex-wrap gap-1 rounded-lg border border-line bg-subtle/40 p-0.5">
          {TABS.map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => setTab(item.key)}
              className={cn(
                'cursor-pointer rounded-md px-2.5 py-1 text-[10px] font-medium transition-colors',
                tab === item.key ? 'bg-panel text-ink shadow-xs' : 'text-ink-3 hover:text-ink-2',
              )}
            >
              {item.label}
            </button>
          ))}
        </div>

        {tab === 'overview' ? (
          <div className="space-y-3">
            {draft.source ? (
              <SourceCard source={draft.source} />
            ) : (
              <EmptyState title="还没有内容" description="先完成抓取，再打开预览。" />
            )}
            {draft.warnings.length > 0 ? (
              <div className="rounded-lg border border-warn/30 bg-warn-soft/50 px-2.5 py-2 text-[10px] leading-4 text-warn">
                {draft.warnings.map((warning) => (
                  <p key={warning}>{warning}</p>
                ))}
              </div>
            ) : null}
            <div className="flex justify-end">
              <Button
                size="sm"
                variant="secondary"
                leftIcon={copyIcon('overview')}
                onClick={() => void copy('overview', overview, '概览')}
              >
                {copied === 'overview' ? '已复制概览' : '复制概览'}
              </Button>
            </div>
          </div>
        ) : null}

        {tab === 'analysis' ? (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-1.5">
              <Button
                size="sm"
                variant="secondary"
                leftIcon={copyIcon('jokes')}
                onClick={() => void copy('jokes', jokes, '笑点表')}
              >
                {copied === 'jokes' ? '已复制笑点表' : '复制笑点表'}
              </Button>
              <Button
                size="sm"
                variant="secondary"
                leftIcon={copyIcon('categories')}
                onClick={() => void copy('categories', categories, '评论分类')}
              >
                {copied === 'categories' ? '已复制分类' : '复制分类'}
              </Button>
              <Button
                size="sm"
                variant="secondary"
                leftIcon={copyIcon('top')}
                onClick={() => void copy('top', topComments, '热评')}
              >
                {copied === 'top' ? '已复制热评' : '复制热评'}
              </Button>
            </div>
            {draft.analysis ? (
              <AnalysisPanels analysis={draft.analysis} topComments={draft.stats?.topComments ?? []} />
            ) : (
              <EmptyState title="还没有分析结果" description="先完成内容拆解，再打开预览。" />
            )}
          </div>
        ) : null}

        {tab === 'comments' ? <CommentTable comments={draft.comments} /> : null}

        {tab === 'copy' ? (
          <div className="grid gap-3 lg:grid-cols-2">
            <section className="flex min-h-0 flex-col overflow-hidden rounded-lg border border-line bg-panel">
              <header className="flex items-center justify-between gap-2 border-b border-line bg-subtle/40 px-3 py-2">
                <h4 className="text-[11px] font-semibold text-ink">Markdown</h4>
                <div className="flex items-center gap-1">
                  <Button size="sm" variant="ghost" onClick={() => selectAll(markdownRef.current, ' Markdown')}>
                    全选
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    leftIcon={copyIcon('markdown')}
                    onClick={() => void copy('markdown', markdown, ' Markdown')}
                  >
                    {copied === 'markdown' ? '已复制' : '复制'}
                  </Button>
                </div>
              </header>
              <pre
                ref={markdownRef}
                className="max-h-[45vh] overflow-auto whitespace-pre-wrap break-words px-3 py-2 font-mono text-[10px] leading-4 text-ink-2"
              >
                {markdown}
              </pre>
            </section>
            <section className="flex min-h-0 flex-col overflow-hidden rounded-lg border border-line bg-panel">
              <header className="flex items-center justify-between gap-2 border-b border-line bg-subtle/40 px-3 py-2">
                <h4 className="text-[11px] font-semibold text-ink">JSON</h4>
                <div className="flex items-center gap-1">
                  <Button size="sm" variant="ghost" onClick={() => selectAll(jsonRef.current, ' JSON')}>
                    全选
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    leftIcon={copyIcon('json')}
                    onClick={() => void copy('json', json, ' JSON')}
                  >
                    {copied === 'json' ? '已复制' : '复制'}
                  </Button>
                </div>
              </header>
              <pre
                ref={jsonRef}
                className="max-h-[45vh] overflow-auto whitespace-pre-wrap break-words px-3 py-2 font-mono text-[10px] leading-4 text-ink-2"
              >
                {json}
              </pre>
            </section>
          </div>
        ) : null}
      </div>
    </Modal>
  )
}
