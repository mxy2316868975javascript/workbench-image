/**
 * 从小红书导入图片：粘贴分享链接 → 本机 ego 解析 → 选择图片 → 写入反推项目。
 * 只负责下载和选择，导入后复用 reverseStore.addFiles 的校验与持久化。
 */
import { useEffect, useRef, useState } from 'react'
import { AlertTriangle, Check, Download, ImageOff, Link2, Loader2, X } from 'lucide-react'
import { parseXhsNote, xhsImageProxyUrl } from '../../lib/xhs-client'
import { downloadXhsImages } from '../../lib/xhs-import'
import type { XhsNote } from '../../lib/xhs'
import { reverseStore } from '../../store/reverseStore'
import { Button, Field, Modal } from '../ui'
import { AsyncImage } from '../viewer'

interface XhsImportDialogProps {
  open: boolean
  onClose: () => void
  initialText: string
  onImported?: () => void
}

export function XhsImportDialog({
  open,
  onClose,
  initialText,
  onImported,
}: XhsImportDialogProps) {
  const [text, setText] = useState('')
  const [parsing, setParsing] = useState(false)
  const [note, setNote] = useState<XhsNote | null>(null)
  const [warning, setWarning] = useState('')
  const [error, setError] = useState('')
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [broken, setBroken] = useState<Set<string>>(new Set())
  const [importing, setImporting] = useState(false)
  const [progress, setProgress] = useState({ done: 0, total: 0 })
  const parseAbortRef = useRef<AbortController | null>(null)
  const importAbortRef = useRef<AbortController | null>(null)
  const parseRequestRef = useRef(0)


  useEffect(() => {
    if (!open) return
    parseRequestRef.current += 1
    parseAbortRef.current?.abort()
    importAbortRef.current?.abort()
    setText(initialText)
    setParsing(false)
    setNote(null)
    setWarning('')
    setError('')
    setSelected(new Set())
    setBroken(new Set())
    setImporting(false)
    setProgress({ done: 0, total: 0 })
    return () => {
      parseAbortRef.current?.abort()
      importAbortRef.current?.abort()
    }
  }, [open, initialText])

  const close = () => {
    importAbortRef.current?.abort()
    parseAbortRef.current?.abort()
    onClose()
  }

  const toggle = (url: string) => {
    if (importing) return
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(url)) next.delete(url)
      else next.add(url)
      return next
    })
  }

  const markBroken = (url: string) => {
    setBroken((prev) => {
      if (prev.has(url)) return prev
      const next = new Set(prev)
      next.add(url)
      return next
    })
  }

  const parse = async () => {
    const raw = text.trim()
    if (!raw) {
      setError('请先粘贴小红书链接或分享文案。')
      return
    }
    parseAbortRef.current?.abort()
    const controller = new AbortController()
    parseAbortRef.current = controller
    const requestId = ++parseRequestRef.current
    setParsing(true)
    setError('')
    setWarning('')
    setNote(null)
    setSelected(new Set())
    setBroken(new Set())
    try {
      const result = await parseXhsNote(raw, controller.signal)
      if (requestId !== parseRequestRef.current || controller.signal.aborted) return
      setNote(result.note)
      setWarning(result.warning ?? '')
      setSelected(new Set(result.note.images.map((image) => image.url)))
    } catch (err) {
      if (controller.signal.aborted || requestId !== parseRequestRef.current) return
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      if (requestId === parseRequestRef.current) setParsing(false)
    }
  }

  const importSelected = async () => {
    if (!note || selected.size === 0 || importing) return
    const chosen = note.images.filter((image) => selected.has(image.url))
    if (chosen.length === 0) return

    const controller = new AbortController()
    importAbortRef.current = controller
    setImporting(true)
    setError('')
    setProgress({ done: 0, total: chosen.length })

    const { files, failures } = await downloadXhsImages({
      note,
      urls: chosen.map((image) => image.url),
      signal: controller.signal,
      onProgress: (done, total) => setProgress({ done, total }),
    })

    if (controller.signal.aborted) {
      setImporting(false)
      return
    }

    let added = 0
    if (files.length > 0) {
      const before = reverseStore.getState().project?.items.length ?? 0
      reverseStore.clearError()
      await reverseStore.addFiles(files)
      const storeError = reverseStore.getState().error
      if (storeError) {
        setError(storeError)
        setImporting(false)
        return
      }
      added = (reverseStore.getState().project?.items.length ?? 0) - before
      if (added > 0) {
        reverseStore.setSourceNote({
          title: note.title,
          author: note.author,
          url: note.url,
          desc: note.desc,
        })
        onImported?.()
      }
    }

    if (failures.length > 0) {
      const failedUrls = new Set(failures.map((failure) => failure.url))
      if (added > 0) {
        // 成功的已经写入项目，只留下失败的供重试，避免重复导入
        setNote({ ...note, images: note.images.filter((image) => failedUrls.has(image.url)) })
        setSelected(new Set(failedUrls))
      }
      setError(
        `已导入 ${added} 张，${failures.length} 张下载失败：${failures[0].message}` +
          (added > 0 ? '。可重试剩余图片。' : ''),
      )
      setImporting(false)
      return
    }

    setImporting(false)
    onClose()
  }

  const importingLabel =
    progress.total > 0 && progress.done >= progress.total
      ? '正在写入项目…'
      : `正在下载 ${progress.done}/${progress.total}`

  return (
    <Modal open={open} onClose={close} title="从小红书导入图片" width="max-w-3xl">
      <div className="space-y-4">
        <Field label="笔记链接或分享文案" hint="支持 xhslink.cn / xiaohongshu.com">
          <textarea
            value={text}
            onChange={(event) => setText(event.target.value)}
            autoFocus
            placeholder="粘贴小红书分享链接，或整段分享文案…"
            className="min-h-20 w-full resize-y p-2.5 text-[12px] leading-relaxed"
          />
        </Field>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="min-w-0 text-[11px] leading-relaxed text-ink-3">
            解析会在本机 ego 浏览器中打开笔记，只读取当前页面的图片地址；首次可能需要十几秒。导入后进入「定风格与 IP」：先一起反推纯视觉风格，再选择或创建一个原创 IP，然后写文案与画面。
          </p>
          <Button
            variant="primary"
            size="sm"
            disabled={parsing || importing || !text.trim()}
            onClick={() => void parse()}
          >
            {parsing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Link2 className="h-3.5 w-3.5" />}
            {parsing ? '正在解析…' : '解析笔记'}
          </Button>
        </div>

        {error && (
          <div className="flex items-start gap-2 rounded-lg bg-danger-soft px-3 py-2 text-[11px] leading-relaxed text-danger">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span className="min-w-0">{error}</span>
          </div>
        )}
        {warning && (
          <div className="rounded-lg bg-warn-soft px-3 py-2 text-[11px] leading-relaxed text-warn">
            {warning}
          </div>
        )}
        {parsing && (
          <p className="text-[11px] text-ink-3">正在通过 ego 打开笔记，请稍候…</p>
        )}

        {note && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-2 rounded-lg border border-line bg-subtle/40 px-3 py-2">
              <div className="min-w-0">
                <div className="line-clamp-2 text-xs font-medium text-ink">
                  {note.title || '未命名笔记'}
                </div>
                <div className="mt-0.5 text-[11px] text-ink-3">
                  {note.author ? `${note.author} · ` : ''}
                  {note.images.length} 张图片
                  {note.desc ? ` · 正文 ${note.desc.length} 字` : ' · 未读取到正文'}
                </div>
                {note.desc && (
                  <div className="mt-1.5 line-clamp-3 text-[11px] leading-relaxed text-ink-2">
                    {note.desc}
                  </div>
                )}
              </div>
            </div>
            {(reverseStore.getState().project?.items.length ?? 0) > 0 && (
              <div className="rounded-lg bg-warn-soft px-3 py-2 text-[11px] leading-relaxed text-warn">
                当前项目已有 {reverseStore.getState().project?.items.length} 张图；继续导入会追加到同一项目，
                可能混用两个笔记的来源和风格。建议先新建反推项目再导入。
              </div>
            )}

            <div className="flex items-center justify-between gap-2 text-[11px] text-ink-3">
              <span>点图片切换选择；解析到的图片默认全部选中，导入后不会自动反推。</span>
              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  disabled={importing}
                  onClick={() => setSelected(new Set(note.images.map((image) => image.url)))}
                  className="cursor-pointer rounded px-1.5 py-0.5 hover:bg-hover hover:text-ink disabled:cursor-not-allowed disabled:opacity-40"
                >
                  全选
                </button>
                <button
                  type="button"
                  disabled={importing}
                  onClick={() => setSelected(new Set())}
                  className="cursor-pointer rounded px-1.5 py-0.5 hover:bg-hover hover:text-ink disabled:cursor-not-allowed disabled:opacity-40"
                >
                  清空
                </button>
              </div>
            </div>

            <div className="grid max-h-[42vh] grid-cols-3 gap-2 overflow-y-auto pr-1 sm:grid-cols-4">
              {note.images.map((image, index) => {
                const checked = selected.has(image.url)
                return (
                  <button
                    type="button"
                    key={image.url}
                    onClick={() => toggle(image.url)}
                    disabled={importing}
                    aria-pressed={checked}
                    title={checked ? '取消选择' : '选择这张'}
                    className={`group relative aspect-[3/4] overflow-hidden rounded-lg border bg-subtle transition-colors ${
                      checked
                        ? 'border-accent ring-2 ring-accent/30'
                        : 'border-line hover:border-accent'
                    } ${importing ? 'cursor-not-allowed opacity-40' : 'cursor-pointer'}`}
                  >
                    {broken.has(image.url) ? (
                      <span className="flex h-full w-full items-center justify-center text-ink-3">
                        <ImageOff className="h-5 w-5" />
                      </span>
                    ) : (
                      <AsyncImage
                        src={xhsImageProxyUrl(image.url)}
                        alt={`笔记图片 ${index + 1}`}
                        loading="lazy"
                        className="h-full w-full object-cover"
                        onError={() => markBroken(image.url)}
                      />
                    )}
                    <span
                      className={`absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full border ${
                        checked
                          ? 'border-accent bg-accent text-white'
                          : 'border-white/80 bg-black/25 text-transparent'
                      }`}
                    >
                      <Check className="h-3.5 w-3.5" />
                    </span>
                    <span className="absolute bottom-1 left-1 rounded bg-black/55 px-1 text-[10px] leading-4 text-white">
                      {index + 1}
                    </span>
                  </button>
                )
              })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
              <span className="text-[11px] text-ink-3">
                {importing
                  ? importingLabel
                  : `已选 ${selected.size} 张`}
              </span>
              {importing ? (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => importAbortRef.current?.abort()}
                >
                  <X className="h-3.5 w-3.5" /> 取消导入
                </Button>
              ) : (
                <Button
                  variant="primary"
                  size="sm"
                  disabled={selected.size === 0}
                  onClick={() => void importSelected()}
                >
                  <Download className="h-3.5 w-3.5" /> 导入所选 {selected.size} 张
                </Button>
              )}
            </div>
          </div>
        )}
      </div>
    </Modal>
  )
}
