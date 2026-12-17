import { Check, Copy } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useImageViewer } from '@/components/image-viewer'
import { Button, EmptyState, Modal } from '@/components/ui'
import { copyText } from '@/lib/clipboard'
import { cn } from '@/lib/cn'
import { messageOf } from '@/lib/errors'
import type { LinkImageLanguage } from '@/lib/link/generate'
import { buildDelivery, buildJsonFromDelivery, buildMarkdownFromDelivery } from '@/lib/link/preview'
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

type PreviewPlan = LinkDraft['imagePlan'][number]

function previewSourceSrc(plan: PreviewPlan, images: string[], sourceUrls: string[]): string {
  if (plan.sourceIndex !== null) {
    return images[plan.sourceIndex] || sourceUrls[plan.sourceIndex] || plan.sourceUrl || ''
  }
  if (!plan.sourceUrl) return ''
  return plan.sourceUrl.startsWith('data:')
    ? plan.sourceUrl
    : `/api/link/image?url=${encodeURIComponent(plan.sourceUrl)}`
}

function previewSourceLabel(plan: PreviewPlan): string {
  if (plan.role === 'cover') return '原封面'
  if (plan.sourceIndex !== null) return `原图 ${plan.sourceIndex + 1}`
  return `原图 ${plan.index + 1}`
}

function previewGeneratedLabel(plan: PreviewPlan, language: LinkImageLanguage): string {
  if (plan.role === 'cover') return language === 'en' ? '英文封面' : '封面'
  const index = plan.sourceIndex !== null ? plan.sourceIndex + 1 : plan.index + 1
  return language === 'en' ? `英文生成图 ${index}` : `生成图 ${index}`
}

export interface ResultPreviewModalProps {
  open: boolean
  draft: LinkDraft
  images: string[]
  generated: Record<number, string>
  generatedEn: Record<number, string>
  language: LinkImageLanguage
  onClose: () => void
}

export function ResultPreviewModal({
  open,
  draft,
  images,
  generated,
  generatedEn,
  language,
  onClose,
}: ResultPreviewModalProps) {
  const [tab, setTab] = useState<Tab>('delivery')
  const [copied, setCopied] = useState<string | null>(null)
  const [exporting, setExporting] = useState(false)
  const timerRef = useRef<number | null>(null)
  const markdownRef = useRef<HTMLPreElement | null>(null)
  const jsonRef = useRef<HTMLPreElement | null>(null)
  const pushToast = useAppStore((state) => state.pushToast)

  const currentGenerated = language === 'en' ? generatedEn : generated
  const currentPlans = useMemo(
    () =>
      (language === 'en' ? draft.enImagePlan : draft.imagePlan).slice().sort((left, right) => left.index - right.index),
    [draft.enImagePlan, draft.imagePlan, language],
  )
  const generatedIndexes = useMemo(() => new Set(Object.keys(currentGenerated).map(Number)), [currentGenerated])
  const delivery = useMemo(
    () => buildDelivery(draft, language, { generatedIndexes }),
    [draft, language, generatedIndexes],
  )
  const markdown = useMemo(() => buildMarkdownFromDelivery(delivery, language), [delivery, language])
  const json = useMemo(() => buildJsonFromDelivery(delivery), [delivery])
  const viewer = useImageViewer()

  const sourceItems = useMemo(
    () =>
      currentPlans
        .map((plan): LinkImageItem | null => {
          const src = previewSourceSrc(plan, images, draft.source?.imageUrls ?? [])
          const label = previewSourceLabel(plan)
          return src
            ? {
                id: `preview-source-${plan.index}`,
                src,
                label,
                alt: label,
                downloadName: `source-${plan.sourceIndex !== null ? plan.sourceIndex + 1 : 'cover'}.png`,
              }
            : null
        })
        .filter((item): item is LinkImageItem => item !== null),
    [currentPlans, draft.source?.imageUrls, images],
  )

  const generatedItems = useMemo(
    () =>
      currentPlans
        .map((plan): LinkImageItem | null => {
          const src = currentGenerated[plan.index]
          const label = previewGeneratedLabel(plan, language)
          return src
            ? {
                id: `preview-generated-${plan.index}`,
                src,
                label,
                alt: label,
                downloadName: `${language === 'en' ? 'generated-en' : 'generated'}-${plan.index + 1}.png`,
              }
            : null
        })
        .filter((item): item is LinkImageItem => item !== null),
    [currentPlans, currentGenerated, language],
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
      const result = await downloadLinkPackage(draft, language)
      if (language === 'en') {
        const missing =
          result.missingEn.length > 0 ? `；缺第 ${result.missingEn.map((index) => index + 1).join('、')} 张` : ''
        pushToast('success', `已导出 ${result.exportedEn} 张英文图${missing}`)
      } else {
        const missing =
          result.missing.length > 0 ? `；缺第 ${result.missing.map((index) => index + 1).join('、')} 张` : ''
        pushToast('success', `已导出 ${result.exportedZh} 张图${missing}`)
      }
    } catch (error) {
      pushToast('error', `导出失败：${messageOf(error)}`)
    } finally {
      setExporting(false)
    }
  }

  return (
    <Modal
      open={open}
      title={language === 'en' ? '英文结果预览' : '结果预览'}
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
            {copied === 'markdown'
              ? language === 'en'
                ? '已复制英文 Markdown'
                : '已复制 Markdown'
              : language === 'en'
                ? '复制英文 Markdown'
                : '复制 Markdown'}
          </Button>
          <Button
            size="sm"
            variant="secondary"
            leftIcon={copyIcon('json')}
            onClick={() => void copy('json', json, ' JSON')}
          >
            {copied === 'json' ? '已复制 JSON' : '复制 JSON'}
          </Button>
          <Button
            size="sm"
            variant="secondary"
            loading={exporting}
            disabled={
              language === 'en'
                ? !draft.enImagePlan.some((plan) => plan.status === 'done' || plan.status === 'sample')
                : !draft.imagePlan.some((plan) => plan.status === 'done' || plan.status === 'sample')
            }
            onClick={() => void handleExport()}
          >
            导出 ZIP
          </Button>
          <span className="text-[10px] text-ink-3">
            {delivery.paragraphs.length} 段正文 · {delivery.images.length} 张输出 ·{' '}
            {Object.keys(currentGenerated).length} 张{language === 'en' ? '英文图' : '生成图'}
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

            {delivery.coverLines.length > 0 ? (
              <div className="rounded-lg border border-line bg-subtle/20 px-3 py-2">
                <h4 className="text-[11px] font-semibold text-ink">封面文案</h4>
                {delivery.coverLines.map((line) => (
                  <p key={line} className="mt-1 text-[10px] leading-4 text-ink-2">
                    · {line}
                  </p>
                ))}
              </div>
            ) : null}

            {delivery.hook || delivery.paragraphs.length > 0 ? (
              <section className="space-y-1.5">
                <h4 className="text-[11px] font-semibold text-ink">正文</h4>
                {delivery.hook ? (
                  <p className="whitespace-pre-wrap text-[11px] font-medium leading-5 text-ink">{delivery.hook}</p>
                ) : null}
                {delivery.paragraphs.map((paragraph) => (
                  <p key={paragraph} className="whitespace-pre-wrap text-[11px] leading-5 text-ink-2">
                    {paragraph}
                  </p>
                ))}
                {delivery.cta ? (
                  <p className="whitespace-pre-wrap text-[11px] leading-5 text-ink-3">{delivery.cta}</p>
                ) : null}
              </section>
            ) : null}

            {language === 'zh' && draft.analysis ? <AnalysisPanels analysis={draft.analysis} /> : null}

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
              {delivery.tags.length > 0 ? (
                <Button
                  size="sm"
                  variant="secondary"
                  leftIcon={copyIcon('tags')}
                  onClick={() => void copy('tags', delivery.tags.map((tag) => `#${tag}`).join(' '), '标签')}
                >
                  {copied === 'tags' ? '已复制标签' : '复制标签'}
                </Button>
              ) : null}
              <Button
                size="sm"
                variant="secondary"
                leftIcon={copyIcon('markdown')}
                onClick={() => void copy('markdown', markdown, ' Markdown')}
              >
                {copied === 'markdown'
                  ? language === 'en'
                    ? '已复制英文 Markdown'
                    : '已复制 Markdown'
                  : language === 'en'
                    ? '复制英文 Markdown'
                    : '复制 Markdown'}
              </Button>
            </div>
          </div>
        ) : null}

        {tab === 'images' ? (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[10px] text-ink-3">
                已生成 {Object.keys(currentGenerated).length} / {currentPlans.length} 张
                {language === 'en' ? '英文图' : ''}
              </span>
            </div>
            {currentPlans.length === 0 ? (
              <EmptyState
                title={language === 'en' ? '还没有英文生成计划' : '还没有生成计划'}
                description={language === 'en' ? '先完成英文翻译，再生成英文图。' : '先完成图片解析，再生成样图。'}
              />
            ) : (
              <div className="space-y-2">
                {currentPlans.map((plan) => {
                  const sourceSrc = previewSourceSrc(plan, images, draft.source?.imageUrls ?? [])
                  const sourceLabel = previewSourceLabel(plan)
                  const generatedLabel = previewGeneratedLabel(plan, language)
                  return (
                    <div
                      key={plan.index}
                      className="grid grid-cols-2 gap-2 rounded-lg border border-line bg-subtle/20 p-2"
                    >
                      <figure>
                        {sourceSrc ? (
                          <>
                            <button
                              type="button"
                              className="block w-full cursor-zoom-in"
                              onClick={() => openSource(plan.index)}
                            >
                              <img src={sourceSrc} alt={sourceLabel} className="w-full rounded-md object-contain" />
                            </button>
                            <figcaption className="mt-1 text-[9px] text-ink-3">{sourceLabel}</figcaption>
                          </>
                        ) : (
                          <div className="flex h-full min-h-24 items-center justify-center rounded-md border border-dashed border-line text-[10px] text-ink-3">
                            无原图（按封面文案生成）
                          </div>
                        )}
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
                                alt={generatedLabel}
                                className="w-full rounded-md object-contain"
                              />
                            </button>
                            <figcaption className="mt-1 flex items-center justify-between text-[9px] text-ink-3">
                              <span>{generatedLabel}</span>
                              <a
                                href={currentGenerated[plan.index]}
                                download={`${language === 'en' ? 'generated-en' : 'link'}-${draft.id}-${plan.index + 1}.png`}
                                className="text-accent hover:underline"
                              >
                                下载
                              </a>
                            </figcaption>
                          </>
                        ) : (
                          <div className="flex h-full min-h-24 items-center justify-center rounded-md border border-dashed border-line text-[10px] text-ink-3">
                            {language === 'en'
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
