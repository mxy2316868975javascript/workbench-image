import { Check, Copy } from 'lucide-react'
import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { Button } from '@/components/ui'
import type { ComicDraft } from '@/lib/comic'
import { useAppStore } from '@/store/appStore'
import { buildComicDoneInfo, buildPublishClipboard, type DoneInfoSection, renderDoneInfoSection } from './doneInfo'

export interface ComicDoneInfoProps {
  draft: ComicDraft
  projectName: string
}

/** 完成节点的只读汇总：按分区展示全部文字信息，支持整段或单区复制。 */
export function ComicDoneInfo({ draft, projectName }: ComicDoneInfoProps) {
  const info = useMemo(() => buildComicDoneInfo(draft, projectName), [draft, projectName])
  const publish = useMemo(() => buildPublishClipboard(draft), [draft])
  const pushToast = useAppStore((state) => state.pushToast)
  const [copied, setCopied] = useState<string | null>(null)
  const timerRef = useRef<number | null>(null)

  useEffect(
    () => () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current)
    },
    [],
  )

  const copy = async (key: string, text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(key)
      if (timerRef.current !== null) window.clearTimeout(timerRef.current)
      timerRef.current = window.setTimeout(() => setCopied(null), 1600)
      pushToast('success', `已复制${label}`)
    } catch {
      pushToast('error', '剪贴板不可用，请手动选中文本复制')
    }
  }

  const copiedIcon = (key: string) =>
    copied === key ? <Check className="h-3.5 w-3.5 text-success" /> : <Copy className="h-3.5 w-3.5" />

  const publishRows = [
    { key: 'publish-title', label: '标题', value: publish.title },
    { key: 'publish-caption', label: '正文', value: publish.caption },
    { key: 'publish-tags', label: '标签', value: publish.tags },
  ]

  return (
    <div className="space-y-2.5">
      <section className="rounded-lg border border-accent/30 bg-accent-soft/25 p-2.5">
        <div className="min-w-0">
          <h4 className="text-[11px] font-semibold text-ink">可直接复制</h4>
          <p className="mt-0.5 text-[10px] text-ink-3">标题、正文、标签按纯文本复制，不带字段名。</p>
        </div>
        <div className="mt-2 space-y-1.5">
          {publishRows.map((row) => (
            <div key={row.key} className="rounded-md border border-line bg-panel px-2 py-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] text-ink-3">{row.label}</span>
                <button
                  type="button"
                  className="inline-flex cursor-pointer items-center gap-1 text-[10px] text-ink-3 transition-colors hover:text-accent disabled:cursor-not-allowed disabled:opacity-45"
                  disabled={!row.value}
                  onClick={() => void copy(row.key, row.value, row.label)}
                >
                  {copied === row.key ? <Check className="h-3 w-3 text-success" /> : <Copy className="h-3 w-3" />}
                  {copied === row.key ? '已复制' : '复制'}
                </button>
              </div>
              <p className="mt-0.5 max-h-24 overflow-y-auto whitespace-pre-wrap break-words text-[11px] leading-4 text-ink">
                {row.value || '未生成'}
              </p>
            </div>
          ))}
        </div>
        <div className="mt-2 grid grid-cols-2 gap-1.5">
          <Button
            size="sm"
            variant="secondary"
            onClick={() => void copy('publish-caption-tags', publish.captionWithTags, '正文和标签')}
            disabled={!publish.captionWithTags}
            leftIcon={copiedIcon('publish-caption-tags')}
          >
            {copied === 'publish-caption-tags' ? '已复制' : '复制正文+标签'}
          </Button>
          <Button
            size="sm"
            variant="primary"
            onClick={() => void copy('publish-all', publish.combined, '整条发布文案')}
            disabled={!publish.combined}
            leftIcon={copiedIcon('publish-all')}
          >
            {copied === 'publish-all' ? '已复制' : '复制整条'}
          </Button>
        </div>
      </section>

      <div className="flex flex-wrap items-center gap-2">
        <h4 className="text-[11px] font-semibold text-ink">完整信息汇总</h4>
        <Button
          size="sm"
          variant="secondary"
          onClick={() => void copy('all', info.text, '全部信息')}
          leftIcon={copiedIcon('all')}
        >
          {copied === 'all' ? '已复制' : '复制全部'}
        </Button>
        <span className="text-[10px] text-ink-3">
          {info.sections.length} 个分区 · {info.text.length} 字
        </span>
      </div>

      {info.sections.map((section) => (
        <DoneSection
          key={section.id}
          section={section}
          copied={copied === section.id}
          onCopy={() => void copy(section.id, renderDoneInfoSection(section), `「${section.title}」`)}
        />
      ))}
    </div>
  )
}

function DoneSection({ section, copied, onCopy }: { section: DoneInfoSection; copied: boolean; onCopy: () => void }) {
  return (
    <section className="overflow-hidden rounded-lg border border-line bg-panel">
      <header className="flex items-center justify-between gap-2 border-b border-line bg-subtle/40 px-2.5 py-1.5">
        <h4 className="text-[11px] font-semibold text-ink">{section.title}</h4>
        <button
          type="button"
          className="inline-flex cursor-pointer items-center gap-1 text-[10px] text-ink-3 transition-colors hover:text-accent"
          onClick={onCopy}
        >
          {copied ? <Check className="h-3 w-3 text-success" /> : <Copy className="h-3 w-3" />}
          {copied ? '已复制' : '复制'}
        </button>
      </header>
      <div className="max-h-80 space-y-2 overflow-y-auto px-2.5 py-2">
        {section.entries.map((item, index) => (
          <div key={item.heading ?? index} className="space-y-1">
            {item.heading ? <p className="text-[10px] font-medium text-accent">{item.heading}</p> : null}
            {item.fields.length > 0 ? (
              <dl className="grid grid-cols-[60px_1fr] gap-x-2 gap-y-0.5 text-[11px] leading-4">
                {item.fields.map((itemField) => (
                  <Fragment key={itemField.label}>
                    <dt className="whitespace-nowrap text-ink-3">{itemField.label}</dt>
                    <dd className="min-w-0 whitespace-pre-wrap break-words text-ink-2">{itemField.value}</dd>
                  </Fragment>
                ))}
              </dl>
            ) : null}
            {item.paragraphs.map((paragraph) => (
              <p
                key={`${item.heading ?? 'text'}-${paragraph}`}
                className="whitespace-pre-wrap break-words rounded-md bg-subtle/40 px-2 py-1.5 text-[11px] leading-5 text-ink-2"
              >
                {paragraph}
              </p>
            ))}
          </div>
        ))}
      </div>
    </section>
  )
}
