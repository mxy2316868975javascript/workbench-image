import { Fragment } from 'react'
import { cn } from '@/lib/cn'
import { type MarkdownInline, parseMarkdownLite } from '@/lib/markdown-lite'

function InlineSpans({ spans }: { spans: MarkdownInline[] }) {
  return (
    <>
      {spans.map((span, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: 同一段文本的样式片段顺序稳定。
        <Fragment key={`${span.bold ? 'b' : 't'}-${index}`}>
          {span.bold ? <strong className="font-semibold text-ink">{span.text}</strong> : span.text}
        </Fragment>
      ))}
    </>
  )
}

/** 交付发布正文的 Markdown 展示：保留复制源码，界面按格式渲染。 */
export function MarkdownText({ text, className }: { text: string; className?: string }) {
  const blocks = parseMarkdownLite(text)
  if (blocks.length === 0) return null
  return (
    <div className={cn('space-y-1.5 text-[11px] leading-5 text-ink-2', className)}>
      {blocks.map((block, index) => {
        const key = `${block.type}-${index}`
        if (block.type === 'heading') {
          return (
            <p key={key} className="text-[12px] font-semibold leading-5 text-ink">
              <InlineSpans spans={block.spans} />
            </p>
          )
        }
        if (block.type === 'list') {
          const List = block.ordered ? 'ol' : 'ul'
          return (
            <List key={key} className={cn('space-y-0.5 pl-4', block.ordered ? 'list-decimal' : 'list-disc')}>
              {block.items.map((item, itemIndex) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: 列表项按原文顺序渲染，可能重复。
                <li key={`${key}-${itemIndex}`}>
                  <InlineSpans spans={item} />
                </li>
              ))}
            </List>
          )
        }
        return (
          <p key={key} className="whitespace-pre-wrap break-words">
            <InlineSpans spans={block.spans} />
          </p>
        )
      })}
    </div>
  )
}
