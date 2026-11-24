/**
 * 独立「图片反推」工作区：上传一张或多张图片，逐张反推 Prompt。
 * 不进入组图策划、不创建反推项目；结果保留最近一份草稿，可复制或填入主生图面板。
 */
import { useEffect, useRef, useState } from 'react'
import {
  AlertTriangle,
  Check,
  Copy,
  ImagePlus,
  Loader2,
  ScanText,
  Settings,
  Sparkles,
  Trash2,
  Wand2,
  X,
} from 'lucide-react'
import { imageReverseStore, useImageReverseStore } from '../../store/imageReverseStore'
import { reverseStore, useReverseStore } from '../../store/reverseStore'
import { store, useStore } from '../../store/store'
import { copyText } from '../../lib/clipboard'
import { formatBytes } from '../../lib/image-utils'
import { MAX_IMAGE_REVERSE_ITEMS } from '../../lib/image-reverse-draft'
import type { ImageReverseItem } from '../../lib/types'
import { AsyncImage, ImageViewer } from '../viewer'
import { AnalysisDetails } from './AnalysisDetails'
import { Badge, Button } from '../ui'

function statusInfo(status: ImageReverseItem['status']): {
  text: string
  tone: 'muted' | 'accent' | 'success' | 'danger'
} {
  if (status === 'reversing') return { text: '反推中', tone: 'accent' }
  if (status === 'ready') return { text: '已反推', tone: 'success' }
  if (status === 'failed') return { text: '反推失败', tone: 'danger' }
  return { text: '待反推', tone: 'muted' }
}

export function ImageReverseWorkspace() {
  const main = useStore()
  const { loaded, items, error } = useImageReverseStore()
  const { effectiveModel, effectiveModelSource } = useReverseStore()
  const [dragging, setDragging] = useState(false)
  const [previewIndex, setPreviewIndex] = useState<number | null>(null)
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    void imageReverseStore.init()
    void reverseStore.init()
  }, [])

  const canAdd = !main.demo
  const reversing = items.some((item) => item.status === 'reversing')
  const modelLabel = effectiveModel
    ? `${effectiveModel} · ${effectiveModelSource === 'text' ? '文本端点' : '视觉端点'}`
    : '未配置反推模型'

  const addFiles = (files: FileList | File[] | null | undefined) => {
    if (!files || files.length === 0) return
    void imageReverseStore.addFiles(files)
  }

  const openPicker = () => {
    if (canAdd) fileRef.current?.click()
  }

  const copy = async (item: ImageReverseItem) => {
    if (await copyText(item.prompt)) {
      setCopiedId(item.id)
      setTimeout(() => setCopiedId((current) => (current === item.id ? null : current)), 1500)
    }
  }

  const goGenerate = (item: ImageReverseItem) => {
    if (!item.prompt.trim()) return
    store.applyPromptFill(item.prompt)
    store.setWorkspace('image')
    if (window.innerWidth < 1024) store.setNarrowView('generate')
  }

  const clear = () => {
    if (items.length === 0) return
    store.requestConfirm({
      title: '清空图片反推',
      message: '将删除当前上传的图片和反推结果；已经填入生图面板的内容不受影响。',
      confirmText: '清空',
      run: () => imageReverseStore.clear(),
    })
  }

  return (
    <section className="flex h-full min-h-0 w-full flex-col">
      <input
        ref={fileRef}
        id="image-reverse-file"
        type="file"
        accept="image/png,image/jpeg,image/webp"
        multiple
        className="hidden"
        onChange={(event) => {
          addFiles(event.target.files)
          event.currentTarget.value = ''
        }}
      />

      <div className="shrink-0 border-b border-line bg-panel px-4 py-3">
        <div className="mx-auto flex w-full max-w-[1200px] flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <ScanText className="h-4 w-4 text-accent" />
              <h2 className="text-sm font-semibold text-ink">图片反推</h2>
              <Badge tone={effectiveModel ? 'success' : 'warn'}>{modelLabel}</Badge>
            </div>
            <p className="mt-1 text-[11px] leading-relaxed text-ink-3">
              上传一张图片反推可直接使用的 Prompt；也可以一次添加多张，逐张反推。不进入组图策划，也不自动重绘。
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {items.length > 1 && (
              <Button
                variant="default"
                size="sm"
                disabled={main.demo || reversing}
                onClick={() => void imageReverseStore.reverseAll()}
              >
                {reversing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                反推全部
              </Button>
            )}
            {reversing && (
              <Button variant="ghost" size="sm" onClick={() => imageReverseStore.cancelReverse()}>
                <X className="h-3.5 w-3.5" /> 取消反推
              </Button>
            )}
            <Button variant="ghost" size="sm" onClick={() => reverseStore.openSettings()}>
              <Settings className="h-3.5 w-3.5" /> 反推设置
            </Button>
            <Button variant="ghost" size="sm" disabled={items.length === 0} onClick={clear}>
              <Trash2 className="h-3.5 w-3.5" /> 清空
            </Button>
          </div>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-[1200px] px-4 py-4">
          {main.demo && (
            <div className="mb-3 flex items-center gap-2 rounded-lg bg-accent-soft px-3 py-2 text-xs text-accent">
              <AlertTriangle className="h-3.5 w-3.5" />
              演示模式不支持上传和反推；请下载仓库后在本地配置端点。
            </div>
          )}
          {error && (
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-danger-soft px-3 py-2 text-xs text-danger">
              <span className="min-w-0">{error}</span>
              <button
                className="shrink-0 cursor-pointer text-danger/70 hover:text-danger"
                onClick={() => reverseStore.openSettings()}
              >
                去反推设置
              </button>
            </div>
          )}

          {!loaded ? (
            <div className="flex items-center justify-center py-20 text-sm text-ink-3">正在加载图片反推草稿…</div>
          ) : items.length === 0 ? (
            <div
              onDragOver={(event) => {
                event.preventDefault()
                if (canAdd) setDragging(true)
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(event) => {
                event.preventDefault()
                setDragging(false)
                if (canAdd) addFiles(event.dataTransfer.files)
              }}
              onPaste={(event) => {
                if (!canAdd) return
                const files = event.clipboardData.files
                if (files.length > 0) {
                  event.preventDefault()
                  addFiles(files)
                }
              }}
              tabIndex={0}
              onClick={openPicker}
              className={`flex flex-col items-center justify-center rounded-2xl border border-dashed px-6 py-16 text-center outline-none transition-colors ${
                dragging ? 'border-accent bg-accent-soft' : 'border-line bg-panel/40'
              } ${canAdd ? 'cursor-pointer hover:border-accent' : 'opacity-70'}`}
            >
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-accent-soft text-accent">
                <ImagePlus className="h-6 w-6" />
              </div>
              <p className="mt-3 text-sm font-medium text-ink">上传一张图片反推 Prompt</p>
              <p className="mt-1 text-[11px] leading-relaxed text-ink-3">
                点击、拖拽或粘贴 PNG / JPEG / WebP；单张 20MB，最多 {MAX_IMAGE_REVERSE_ITEMS} 张。
              </p>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-panel p-3">
                <div className="text-[11px] text-ink-3">
                  当前 {items.length} 张图片 · {formatBytes(items.reduce((sum, item) => sum + item.sourceBlob.size, 0))}
                </div>
                <Button variant="ghost" size="sm" disabled={!canAdd} onClick={openPicker}>
                  <ImagePlus className="h-3.5 w-3.5" /> 继续添加图片
                </Button>
              </div>

              <div className={items.length === 1 ? 'mx-auto mt-4 max-w-3xl' : 'mt-4 grid items-stretch gap-4 md:grid-cols-2 2xl:grid-cols-3'}>
                {items.map((item, index) => (
                  <ImageReverseCard
                    key={item.id}
                    item={item}
                    index={index}
                    demo={main.demo}
                    copied={copiedId === item.id}
                    onPreview={() => setPreviewIndex(index)}
                    onReverse={() => void imageReverseStore.reverseItem(item.id)}
                    onCopy={() => void copy(item)}
                    onGenerate={() => goGenerate(item)}
                    onRemove={() => imageReverseStore.removeItem(item.id)}
                  />
                ))}
              </div>
            </>
          )}
        </div>
      </div>

      {previewIndex !== null && (
        <ImageViewer
          items={items.map((item, index) => ({
            id: item.id,
            src: item.sourceBlob,
            title: `图片 ${index + 1}`,
            caption: item.prompt.trim() || undefined,
          }))}
          index={previewIndex}
          onIndexChange={setPreviewIndex}
          onClose={() => setPreviewIndex(null)}
          active={main.workspace === 'image-reverse'}
          title="图片反推"
          zoom
          download
        />
      )}
    </section>
  )
}

function ImageReverseCard({
  item,
  index,
  demo,
  copied,
  onPreview,
  onReverse,
  onCopy,
  onGenerate,
  onRemove,
}: {
  item: ImageReverseItem
  index: number
  demo: boolean
  copied: boolean
  onPreview: () => void
  onReverse: () => void
  onCopy: () => void
  onGenerate: () => void
  onRemove: () => void
}) {
  const status = statusInfo(item.status)
  const reversing = item.status === 'reversing'
  const hasPrompt = !!item.prompt.trim()
  const reverseLabel = item.status === 'ready' ? '重新反推' : item.status === 'failed' ? '重试' : '反推'

  return (
    <article className="flex h-[640px] min-h-0 min-w-0 flex-col overflow-hidden rounded-xl border border-line bg-panel sm:h-[680px] 2xl:h-[720px]">
      <div className="relative h-60 shrink-0 overflow-hidden border-b border-line bg-subtle">
        <button onClick={onPreview} title="预览原图" className="absolute inset-0 h-full w-full cursor-zoom-in">
          <AsyncImage
            blob={item.sourceBlob}
            className="h-full w-full object-contain"
            alt={`图片 ${index + 1}`}
          />
        </button>
        <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex items-start justify-between p-3">
          <div className="flex items-center gap-1.5">
            <span className="rounded-md bg-black/55 px-1.5 py-0.5 text-[11px] text-white">#{index + 1}</span>
            <Badge tone={status.tone}>{status.text}</Badge>
          </div>
          <button
            onClick={onRemove}
            title="删除这张图片"
            className="pointer-events-auto shrink-0 cursor-pointer rounded-md bg-black/45 p-1.5 text-white/90 hover:bg-danger hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
        {(item.error || item.warning) && (
          <div className="pointer-events-none absolute inset-x-3 bottom-3 z-10 space-y-1">
            {item.error && <div className="line-clamp-2 rounded bg-danger-soft/95 px-2 py-1 text-[10px] text-danger">{item.error}</div>}
            {item.warning && <div className="line-clamp-2 rounded bg-warn-soft/95 px-2 py-1 text-[10px] text-warn">{item.warning}</div>}
          </div>
        )}
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-2 p-3">
        <div className="flex min-h-9 shrink-0 flex-wrap items-center gap-1.5">
          <Button
            variant={hasPrompt ? 'default' : 'primary'}
            size="sm"
            disabled={demo || reversing}
            onClick={onReverse}
          >
            {reversing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ScanText className="h-3.5 w-3.5" />}
            {reverseLabel}
          </Button>
          <Button variant="ghost" size="sm" disabled={!hasPrompt || reversing} onClick={onCopy}>
            {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? '已复制' : '复制'}
          </Button>
          <Button variant="primary" size="sm" disabled={!hasPrompt || reversing || demo} onClick={onGenerate}>
            <Wand2 className="h-3.5 w-3.5" /> 去生图
          </Button>
        </div>

        <textarea
          value={item.prompt}
          disabled={reversing}
          onChange={(event) => imageReverseStore.updatePrompt(item.id, event.target.value)}
          placeholder="反推后的 Prompt 会显示在这里，可直接编辑；也可以复制后去生图…"
          className="h-40 min-h-40 max-h-40 w-full resize-none overflow-y-auto p-2.5 text-[12px] leading-relaxed"
        />

        <div className="h-40 shrink-0 overflow-y-auto border-t border-line pt-2">
          {item.analysis ? (
            <AnalysisDetails analysis={item.analysis} />
          ) : (
            <div className="px-2.5 py-2 text-[11px] text-ink-3">反推完成后显示结构化分析</div>
          )}
        </div>
      </div>
    </article>
  )
}
