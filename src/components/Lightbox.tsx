/** 全屏预览灯箱：缩放/平移、上下张导航、下载、复制提示词、元信息 */
import { useState } from 'react'
import { ClipboardCopy, Trash2 } from 'lucide-react'
import { store, useStore } from '../store/store'
import { formatDuration } from '../lib/image-utils'
import { ImageViewer, ViewerButton, extensionOf } from './viewer'
import type { ViewerItem } from './viewer'
import type { ImageRecord } from '../lib/types'

export function Lightbox() {
  const { lightbox, images } = useStore()
  if (!lightbox) return null

  // 完整 Blob 按需从 IndexedDB 取；内存里只有缩略图与元信息
  const items: ViewerItem[] = lightbox.imageIds.map((id) => ({
    id,
    resolveSrc: async () => {
      const record = await store.getFullImage(id)
      return record?.blob
    },
  }))

  return (
    <ImageViewer
      items={items}
      index={lightbox.index}
      onIndexChange={(next) => store.lightboxNav(next - lightbox.index)}
      onClose={() => store.closeLightbox()}
      zoom
      download
      downloadName={(item, mime) => `image-${item.id.slice(-6)}.${extensionOf(mime)}`}
      info={(item) => <ImageMeta record={images[item.id]} />}
      actions={(item) => <ImageActions id={item.id} prompt={images[item.id]?.prompt} />}
    />
  )
}

function ImageMeta({ record }: { record?: ImageRecord }) {
  if (!record) return <div className="h-5 text-xs text-white/40">加载元信息…</div>
  return (
    <>
      <p className="text-xs leading-relaxed break-words text-white/85">{record.prompt}</p>
      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] tabular-nums text-white/50">
        {record.width ? (
          <span>
            {record.width}×{record.height}
          </span>
        ) : null}
        {record.durationMs ? <span>耗时 {formatDuration(record.durationMs)}</span> : null}
        {record.usage ? (
          <span>
            tokens {record.usage.total_tokens}（出图 {record.usage.output_tokens}）
          </span>
        ) : null}
        {record.revisedPrompt && record.revisedPrompt !== record.prompt ? (
          <span className="max-w-[50%] truncate" title={record.revisedPrompt}>
            改写：{record.revisedPrompt}
          </span>
        ) : null}
        <span className="uppercase">{record.mime?.replace('image/', '')}</span>
      </div>
    </>
  )
}

function ImageActions({ id, prompt }: { id: string; prompt?: string }) {
  const [copied, setCopied] = useState(false)

  const copyPrompt = () => {
    if (!prompt) return
    navigator.clipboard.writeText(prompt).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 1200)
    })
  }

  return (
    <>
      {prompt ? (
        <ViewerButton title="复制提示词" onClick={copyPrompt}>
          <span className="flex items-center gap-1 px-1 text-xs">
            <ClipboardCopy className="h-3.5 w-3.5" /> {copied ? '已复制' : '复制'}
          </span>
        </ViewerButton>
      ) : null}
      <ViewerButton
        title="删除这张图片"
        onClick={() => {
          store.requestConfirm({
            title: '删除图片',
            message: '将永久删除这张图片，不可恢复。',
            confirmText: '删除',
            run: () => store.deleteImage(id),
          })
        }}
      >
        <span className="flex items-center gap-1 px-1 text-xs">
          <Trash2 className="h-3.5 w-3.5" /> 删除
        </span>
      </ViewerButton>
    </>
  )
}
