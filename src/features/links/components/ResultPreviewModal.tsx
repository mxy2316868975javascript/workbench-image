import { Check, Copy } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useImageViewer } from '@/components/image-viewer'
import { Button, EmptyState, Modal } from '@/components/ui'
import { copyText } from '@/lib/clipboard'
import { cn } from '@/lib/cn'
import { messageOf } from '@/lib/errors'
import { buildDelivery, buildEnglishMarkdown, buildJson, buildMarkdown } from '@/lib/link/preview'
import type { LinkDraft } from '@/lib/link/types'
import { useAppStore } from '@/store/appStore'
import { downloadLinkPackage } from '../exportPackage'
import { AnalysisPanels } from './AnalysisPanels'
import type { LinkImageItem } from './LinkImageGrid'

type Tab = 'delivery' | 'images' | 'copy'

const TABS: Array<{ key: Tab; label: string }> = [
  { key: 'delivery', label: '交付' },
  { key: 'images', label: '图片' },
  { key: 'copy', label: '复制' },
]

export interface ResultPreviewModalProps {
  open: boolean
  draft: LinkDraft
  images: string[]
  generated: Record<number, string>
  generatedEn: Record<number, string>
  onClose: () => void
}

export function ResultPreviewModal({ open, draft, images, generated, generatedEn, onClose }: ResultPreviewModalProps) {
  const [tab, setTab] = useState<Tab>('delivery')
  const [imageLanguage, setImageLanguage] = useState<'zh' | 'en'>('zh')
  const [copied, setCopied] = useState<string | null>(null)
  const [exporting, setExporting] = useState(false)
  const timerRef = useRef<number | null>(null)
  const markdownRef = useRef<HTMLPreElement | null>(null)
  const jsonRef = useRef<HTMLPreElement | null>(null)
  const pushToast = useAppStore((state) => state.pushToast)

  const delivery = useMemo(() => buildDelivery(draft), [draft])
  const markdown = useMemo(() => buildMarkdown(draft), [draft])
  const englishMarkdown = useMemo(() => buildEnglishMarkdown(draft), [draft])
  const currentGenerated = imageLanguage === 'en' ? generatedEn : generated
  const json = useMemo(() => buildJson(draft), [draft])
  const viewer = useImageViewer()

  const sourceItems = useMemo(
    () =>
      draft.imagePlan
        .map((plan): LinkImageItem | null => {
          const src = images[plan.index] || plan.sourceUrl || draft.source?.imageUrls[plan.index] || ''
          return src
            ? {
                id: `preview-source-${plan.index}`,
                src,
                label: `原图 ${plan.index + 1}`,
                alt: `原图 ${plan.index + 1}`,
                downloadName: `source-${plan.index + 1}.png`,
              }
            : null
        })
        .filter((item): item is LinkImageItem => item !== null),
    [draft.imagePlan, draft.source?.imageUrls, images],
  )

  const generatedItems = useMemo(
    () =>
      draft.imagePlan
        .map((plan): LinkImageItem | null => {
          const src = currentGenerated[plan.index]
          return src
            ? {
                id: `preview-generated-${plan.index}`,
                src,
                label: `${imageLanguage === 'en' ? '英文生成图' : '生成图'} ${plan.index + 1}`,
                alt: `生成图 ${plan.index + 1}`,
                downloadName: `${imageLanguage === 'en' ? 'generated-en' : 'generated'}-${plan.index + 1}.png`,
              }
            : null
        })
        .filter((item): item is LinkImageItem => item !== null),
    [draft.imagePlan, currentGenerated, imageLanguage],
  )

  const openSource = (planIndex: number) => {
    const target = sourceItems.findIndex((item) => item.id === `preview-source-${planIndex}`)
    if (target >= 0) viewer.open(sourceItems, target, { allowDownload: true })
  }

  const openGenerated = (planIndex: number) => {
    const target = generatedItems.findIndex((item) => item.id === `preview-generated-${planIndex}`)
    if (target >= 0) viewer.open(generatedItems, target, { allowDownload: true })
  }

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

  const handleExport = async () => {
    if (exporting) return
    setExporting(true)
    try {
      const result = await downloadLinkPackage(draft)
      const parts = [
        result.exportedZh > 0 ? `中文 ${result.exportedZh} 张` : '',
        result.exportedEn > 0 ? `英文 ${result.exportedEn} 张` : '',
      ].filter(Boolean)
      const missingParts = [
        result.missing.length > 0 ? `中文缺第 ${result.missing.map((index) => index + 1).join('、')} 张` : '',
        result.missingEn.length > 0 ? `英文缺第 ${result.missingEn.map((index) => index + 1).join('、')} 张` : '',
      ].filter(Boolean)
      const missingText = missingParts.length > 0 ? `；${missingParts.join('；')}` : ''
      pushToast('success', `已导出 ${result.exported} 张图（${parts.join(' / ')}）${missingText}`)
    } catch (error) {
      pushToast('error', `导出失败：${messageOf(error)}`)
    } finally {
      setExporting(false)
    }
  }

  return (
    <Modal
      open={open}
      title="结果预览"
      description="最终交付物；按交付、图片查看，或复制 Markdown / JSON。"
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
          {englishMarkdown ? (
            <Button
              size="sm"
              variant="secondary"
              leftIcon={copyIcon('markdown-en')}
              onClick={() => void copy('markdown-en', englishMarkdown, '英文 Markdown')}
            >
              {copied === 'markdown-en' ? '已复制英文' : '复制英文 Markdown'}
            </Button>
          ) : null}
          <Button
            size="sm"
            variant="secondary"
            loading={exporting}
            disabled={
              !draft.imagePlan.some((plan) => plan.status === 'done' || plan.status === 'sample') &&
              !draft.enImagePlan.some((plan) => plan.status === 'done' || plan.status === 'sample')
            }
            onClick={() => void handleExport()}
          >
            导出 ZIP
          </Button>
          <span className="text-[10px] text-ink-3">
            {delivery.paragraphs.length} 段正文 · {delivery.images.length} 张原图 · {Object.keys(generated).length}{' '}
            张生成图
            {Object.keys(generatedEn).length > 0 ? ` · ${Object.keys(generatedEn).length} 张英文图` : ''}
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

        {tab === 'delivery' ? (
          <div className="space-y-3">
            <div className="rounded-lg border border-line bg-subtle/25 px-3 py-2">
              <h3 className="text-[13px] font-semibold text-ink">{delivery.title || '未命名内容'}</h3>
              <p className="mt-1 text-[10px] text-ink-3">
                {delivery.platform}
                {delivery.author ? ` · ${delivery.author}` : ''}
                {delivery.publishedAt ? ` · ${new Date(delivery.publishedAt).toLocaleDateString('zh-CN')}` : ''}
              </p>
              {delivery.tags.length > 0 ? (
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {delivery.tags.map((tag) => (
                    <span key={tag} className="rounded-md bg-subtle/70 px-1.5 py-0.5 text-[9px] text-ink-2">
                      #{tag}
                    </span>
                  ))}
                </div>
              ) : null}
            </div>

            {delivery.paragraphs.length > 0 ? (
              <section className="space-y-1.5">
                <h4 className="text-[11px] font-semibold text-ink">正文</h4>
                {delivery.paragraphs.map((paragraph) => (
                  <p key={paragraph} className="whitespace-pre-wrap text-[11px] leading-5 text-ink-2">
                    {paragraph}
                  </p>
                ))}
              </section>
            ) : null}

            {draft.analysis ? <AnalysisPanels analysis={draft.analysis} /> : null}

            {delivery.english ? (
              <section className="space-y-1.5 rounded-lg border border-accent/25 bg-accent-soft/20 px-3 py-2">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-[11px] font-semibold text-ink">English</h4>
                  <span className="text-[9px] text-ink-3">result-en.md</span>
                </div>
                <p className="text-[12px] font-semibold text-ink">{delivery.english.title}</p>
                {delivery.english.tags.length > 0 ? (
                  <p className="text-[10px] text-ink-3">{delivery.english.tags.join(', ')}</p>
                ) : null}
                {delivery.english.paragraphs.map((paragraph) => (
                  <p key={paragraph} className="whitespace-pre-wrap text-[11px] leading-5 text-ink-2">
                    {paragraph}
                  </p>
                ))}
                {delivery.english.summary ? (
                  <p className="text-[10px] leading-4 text-ink-2">
                    <span className="font-medium text-ink">Summary: </span>
                    {delivery.english.summary}
                  </p>
                ) : null}
                {delivery.english.insights.length > 0 ? (
                  <ul className="list-disc space-y-0.5 pl-4 text-[10px] leading-4 text-ink-2">
                    {delivery.english.insights.map((insight) => (
                      <li key={insight}>{insight}</li>
                    ))}
                  </ul>
                ) : null}
              </section>
            ) : null}

            {delivery.warnings.length > 0 ? (
              <div className="rounded-lg border border-warn/30 bg-warn-soft/50 px-2.5 py-2 text-[10px] leading-4 text-warn">
                {delivery.warnings.map((warning) => (
                  <p key={warning}>{warning}</p>
                ))}
              </div>
            ) : null}

            <div className="flex justify-end gap-1.5">
              <Button
                size="sm"
                variant="secondary"
                leftIcon={copyIcon('title')}
                onClick={() => void copy('title', delivery.title, '标题')}
              >
                {copied === 'title' ? '已复制标题' : '复制标题'}
              </Button>
              <Button
                size="sm"
                variant="secondary"
                leftIcon={copyIcon('markdown')}
                onClick={() => void copy('markdown', markdown, ' Markdown')}
              >
                {copied === 'markdown' ? '已复制 Markdown' : '复制 Markdown'}
              </Button>
              {englishMarkdown ? (
                <Button
                  size="sm"
                  variant="secondary"
                  leftIcon={copyIcon('markdown-en')}
                  onClick={() => void copy('markdown-en', englishMarkdown, '英文 Markdown')}
                >
                  {copied === 'markdown-en' ? '已复制英文' : '复制英文 Markdown'}
                </Button>
              ) : null}
            </div>
          </div>
        ) : null}

        {tab === 'images' ? (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[10px] text-ink-3">
                已生成 {Object.keys(currentGenerated).length} / {draft.imagePlan.length} 张
              </span>
              {Object.keys(generatedEn).length > 0 ? (
                <div className="flex gap-1 rounded-lg border border-line bg-subtle/40 p-0.5">
                  {(
                    [
                      { key: 'zh', label: '中文图' },
                      { key: 'en', label: '英文图' },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => setImageLanguage(item.key)}
                      className={cn(
                        'cursor-pointer rounded-md px-2 py-0.5 text-[10px] font-medium transition-colors',
                        imageLanguage === item.key ? 'bg-panel text-ink shadow-xs' : 'text-ink-3 hover:text-ink-2',
                      )}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
            {draft.imagePlan.length === 0 ? (
              <EmptyState title="还没有生成计划" description="先完成图片解析，再生成样图。" />
            ) : (
              <div className="space-y-2">
                {draft.imagePlan.map((plan) => {
                  const sourceSrc = images[plan.index] || plan.sourceUrl || draft.source?.imageUrls[plan.index] || ''
                  return (
                    <div
                      key={plan.index}
                      className="grid grid-cols-2 gap-2 rounded-lg border border-line bg-subtle/20 p-2"
                    >
                      <figure>
                        <button
                          type="button"
                          className="block w-full cursor-zoom-in"
                          disabled={!sourceSrc}
                          onClick={() => openSource(plan.index)}
                        >
                          <img
                            src={sourceSrc}
                            alt={`原图 ${plan.index + 1}`}
                            className="w-full rounded-md object-contain"
                          />
                        </button>
                        <figcaption className="mt-1 text-[9px] text-ink-3">原图 {plan.index + 1}</figcaption>
                      </figure>
                      <figure>
                        {currentGenerated[plan.index] ? (
                          <>
                            <button
                              type="button"
                              className="block w-full cursor-zoom-in"
                              onClick={() => openGenerated(plan.index)}
                            >
                              <img
                                src={currentGenerated[plan.index]}
                                alt={`生成图 ${plan.index + 1}`}
                                className="w-full rounded-md object-contain"
                              />
                            </button>
                            <figcaption className="mt-1 flex items-center justify-between text-[9px] text-ink-3">
                              <span>生成图 {plan.index + 1}</span>
                              <a
                                href={currentGenerated[plan.index]}
                                download={`${imageLanguage === 'en' ? 'generated-en' : 'link'}-${draft.id}-${plan.index + 1}.png`}
                                className="text-accent hover:underline"
                              >
                                下载
                              </a>
                            </figcaption>
                          </>
                        ) : (
                          <div className="flex h-full min-h-24 items-center justify-center rounded-md border border-dashed border-line text-[10px] text-ink-3">
                            {imageLanguage === 'en'
                              ? Object.keys(generatedEn).length === 0
                                ? '还没有英文图'
                                : '待生成'
                              : plan.status === 'error'
                                ? '生成失败'
                                : plan.status === 'done'
                                  ? '图片已生成'
                                  : '待生成'}
                          </div>
                        )}
                      </figure>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        ) : null}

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
