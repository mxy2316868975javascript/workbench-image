/** 风格生图：选一个图鉴画风预设，填主体提示词，按当前图片端点出图。 */

import { Download, ImageIcon, Palette, Square, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { SettingsButton } from '@/app/layout/SettingsButton'
import { useImageViewer } from '@/components/image-viewer'
import { Badge, Button, EmptyState, Field, PageHeader, Select, Spinner, Textarea } from '@/components/ui'
import { copyText } from '@/lib/clipboard'
import { cn } from '@/lib/cn'
import { ENDPOINTS } from '@/lib/endpoints'
import { AppError, messageOf } from '@/lib/errors'
import { blobToDataUrl, dataUrlToBlob } from '@/lib/image-data'
import { ensureImageDataUrl, imageToDataUrl, streamImage } from '@/lib/openai/images'
import { IMAGE_CONNECT_TIMEOUT_MS, IMAGE_IDLE_TIMEOUT_MS } from '@/lib/openai/timeouts'
import type { ReferenceImage } from '@/lib/openai/types'
import {
  composeStylePrompt,
  expandStyleSubject,
  STYLE_PRESETS,
  STYLE_SIZES,
  type StylePreset,
  type StyleSize,
  stylePresetById,
} from '@/lib/styleStudio'
import { buildZip, downloadBlob } from '@/lib/zip'
import { useAppStore } from '@/store/appStore'

const STORAGE_KEY = 'workbench-style-studio'
const CUSTOM_PRESET_ID = 'custom'

interface StudioImage {
  id: string
  dataUrl: string
  partial: boolean
  prompt: string
  presetName: string
  size: string
}

interface SavedForm {
  presetId: string
  subject: string
  stylePrompt: string
  negativePrompt: string
  size: StyleSize
  count: number
  useReference: boolean
  autoExpand: boolean
}

function readSavedForm(): Partial<SavedForm> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return {}
    const value = JSON.parse(raw) as Record<string, unknown>
    return {
      presetId: typeof value.presetId === 'string' ? value.presetId : undefined,
      subject: typeof value.subject === 'string' ? value.subject : undefined,
      stylePrompt: typeof value.stylePrompt === 'string' ? value.stylePrompt : undefined,
      negativePrompt: typeof value.negativePrompt === 'string' ? value.negativePrompt : undefined,
      size: STYLE_SIZES.some((item) => item.value === value.size) ? (value.size as StyleSize) : undefined,
      count: typeof value.count === 'number' ? Math.min(4, Math.max(1, Math.trunc(value.count))) : undefined,
      useReference: typeof value.useReference === 'boolean' ? value.useReference : undefined,
      autoExpand: typeof value.autoExpand === 'boolean' ? value.autoExpand : undefined,
    }
  } catch {
    return {}
  }
}

const SAVED_FORM = readSavedForm()

function extensionOf(mime: string): string {
  if (mime.includes('png')) return 'png'
  if (mime.includes('webp')) return 'webp'
  return 'jpg'
}

function isAborted(error: unknown): boolean {
  return error instanceof AppError && error.kind === 'aborted'
}

async function loadReferenceImages(preset: StylePreset | null): Promise<ReferenceImage[]> {
  if (!preset) return []
  const references: ReferenceImage[] = []
  for (const path of preset.referenceImages) {
    try {
      const response = await fetch(path)
      if (!response.ok) continue
      const blob = await response.blob()
      references.push({ dataUrl: await blobToDataUrl(blob), name: path.split('/').pop() })
    } catch {
      // 参考图加载失败不阻断生图，只少一张参考
    }
  }
  return references
}

function initialPreset(): StylePreset {
  const saved = SAVED_FORM.presetId ? stylePresetById(SAVED_FORM.presetId) : undefined
  if (saved) return saved
  const first = STYLE_PRESETS[0]
  if (!first) throw new Error('缺少风格预设')
  return first
}

export function StyleStudioPage() {
  const initial = initialPreset()
  const [presetId, setPresetId] = useState(SAVED_FORM.presetId === CUSTOM_PRESET_ID ? CUSTOM_PRESET_ID : initial.id)
  const [subject, setSubject] = useState(SAVED_FORM.subject ?? '')
  const [stylePrompt, setStylePrompt] = useState(SAVED_FORM.stylePrompt ?? initial.stylePrompt)
  const [negativePrompt, setNegativePrompt] = useState(SAVED_FORM.negativePrompt ?? initial.negativePrompt)
  const [size, setSize] = useState<StyleSize>(SAVED_FORM.size ?? initial.defaultSize)
  const [count, setCount] = useState(SAVED_FORM.count ?? 1)
  const [useReference, setUseReference] = useState(SAVED_FORM.useReference ?? true)
  const [autoExpand, setAutoExpand] = useState(SAVED_FORM.autoExpand ?? true)

  const [running, setRunning] = useState(false)
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')
  const [results, setResults] = useState<StudioImage[]>([])

  const controllerRef = useRef<AbortController | null>(null)
  const runIdRef = useRef(0)
  const viewer = useImageViewer()
  const pushToast = useAppStore((state) => state.pushToast)

  const preset = stylePresetById(presetId) ?? null
  const expandedSubject = useMemo(
    () => expandStyleSubject({ subject, presetId, autoExpand }),
    [subject, presetId, autoExpand],
  )
  const composedPrompt = useMemo(
    () => composeStylePrompt({ stylePrompt, subject: expandedSubject }),
    [stylePrompt, expandedSubject],
  )

  useEffect(() => {
    const form: SavedForm = {
      presetId,
      subject,
      stylePrompt,
      negativePrompt,
      size,
      count,
      useReference,
      autoExpand,
    }
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(form))
    } catch {
      // localStorage 不可用时不影响生图
    }
  }, [presetId, subject, stylePrompt, negativePrompt, size, count, useReference, autoExpand])

  useEffect(() => {
    return () => {
      runIdRef.current += 1
      controllerRef.current?.abort()
    }
  }, [])

  function selectPreset(id: string) {
    if (running) return
    setPresetId(id)
    if (id === CUSTOM_PRESET_ID) {
      setStylePrompt('')
      setUseReference(false)
      return
    }
    const next = stylePresetById(id)
    if (!next) return
    setStylePrompt(next.stylePrompt)
    setNegativePrompt(next.negativePrompt)
    setSize(next.defaultSize)
    setUseReference(true)
  }

  function patchResult(id: string, patch: Partial<StudioImage>) {
    setResults((previous) => previous.map((item) => (item.id === id ? { ...item, ...patch } : item)))
  }

  async function run() {
    if (running) return
    if (!subject.trim()) {
      setError('先写主体提示词，只填一个名词即可，例如：龙眼。')
      return
    }
    if (!stylePrompt.trim()) {
      setError('画风提示词为空，选一个风格预设或手动填写。')
      return
    }
    if (!ENDPOINTS.image.baseUrl || !ENDPOINTS.image.model) {
      setError('未配置图片模型，请先在设置里填写图片端点和模型。')
      return
    }

    const controller = new AbortController()
    controllerRef.current = controller
    const runId = ++runIdRef.current
    const prompt = composedPrompt
    const presetName = preset?.name ?? '自定义风格'

    setRunning(true)
    setError('')
    setResults([])
    setStatus('读取风格参考图…')

    try {
      const references = useReference ? await loadReferenceImages(preset) : []
      const hasReferences = references.length > 0

      for (let index = 0; index < count; index += 1) {
        if (runId !== runIdRef.current) return
        const id = `${Date.now()}-${index}`
        setResults((previous) => [...previous, { id, dataUrl: '', partial: true, prompt, presetName, size }])
        setStatus(`正在生成第 ${index + 1}/${count} 张…`)

        const events = streamImage(
          { baseUrl: ENDPOINTS.image.baseUrl, apiKey: ENDPOINTS.image.apiKey },
          {
            model: ENDPOINTS.image.model,
            prompt,
            n: 1,
            size,
            partialImages: 3,
            negativePrompt: negativePrompt.trim() || undefined,
            referenceImages: hasReferences ? references : undefined,
            referenceMode: ENDPOINTS.image.refMode,
            inputFidelity: hasReferences && ENDPOINTS.image.refMode === 'edits' ? 'low' : undefined,
            extra: { response_format: 'b64_json' },
          },
          {
            signal: controller.signal,
            connectTimeoutMs: IMAGE_CONNECT_TIMEOUT_MS,
            idleTimeoutMs: IMAGE_IDLE_TIMEOUT_MS,
            logLabel: `风格生图·${presetName}`,
          },
        )

        let finished = false
        for await (const event of events) {
          if (runId !== runIdRef.current) return
          if (event.type === 'done') continue
          const dataUrl = imageToDataUrl(event.image)
          if (!dataUrl) continue
          if (event.type === 'partial') {
            patchResult(id, { dataUrl, partial: true })
            continue
          }
          const finalUrl = /^https?:/.test(dataUrl) ? await ensureImageDataUrl(dataUrl, controller.signal) : dataUrl
          patchResult(id, { dataUrl: finalUrl, partial: false })
          finished = true
          break
        }
        if (!finished) {
          patchResult(id, { partial: false })
          setResults((previous) => previous.filter((item) => item.id !== id || item.dataUrl))
          setError(`第 ${index + 1} 张没有返回图片，可调整提示词后重试。`)
          break
        }
      }
      if (runId === runIdRef.current) setStatus('')
    } catch (caught) {
      if (runId === runIdRef.current && !isAborted(caught)) setError(messageOf(caught))
    } finally {
      if (runId === runIdRef.current) {
        setRunning(false)
        setStatus('')
        setResults((previous) => previous.filter((item) => item.dataUrl))
        controllerRef.current = null
      }
    }
  }

  function stop() {
    runIdRef.current += 1
    controllerRef.current?.abort()
    controllerRef.current = null
    setRunning(false)
    setStatus('')
    setResults((previous) => previous.filter((item) => item.dataUrl))
  }

  const finishedImages = results.filter((item) => item.dataUrl && !item.partial)
  const viewerImages = finishedImages.map((item, index) => ({
    id: item.id,
    src: item.dataUrl,
    alt: `${item.presetName} 第 ${index + 1} 张`,
    title: `${item.presetName} · ${index + 1}`,
    downloadName: `style-${item.presetName}-${index + 1}`,
  }))

  function openResult(id: string) {
    const index = viewerImages.findIndex((item) => item.id === id)
    if (index >= 0) viewer.open(viewerImages, index, { allowDownload: true })
  }

  function downloadResult(item: StudioImage, index: number) {
    const blob = dataUrlToBlob(item.dataUrl)
    downloadBlob(blob, `style-${item.presetName}-${index + 1}.${extensionOf(blob.type)}`)
  }

  async function downloadAll() {
    if (finishedImages.length === 0) return
    const entries = await Promise.all(
      finishedImages.map(async (item, index) => {
        const blob = dataUrlToBlob(item.dataUrl)
        return {
          path: `${String(index + 1).padStart(2, '0')}-${item.presetName}.${extensionOf(blob.type)}`,
          data: new Uint8Array(await blob.arrayBuffer()),
        }
      }),
    )
    downloadBlob(buildZip(entries), `style-studio-${Date.now()}.zip`)
  }

  async function copyPrompt() {
    if (!composedPrompt) return
    const ok = await copyText(composedPrompt)
    pushToast(ok ? 'success' : 'error', ok ? '已复制完整提示词' : '复制失败，请手动选择文本复制')
  }

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden">
      <PageHeader
        icon={<Palette className="h-4 w-4" />}
        title="风格生图"
        badges={<Badge tone="accent">复古博物图鉴</Badge>}
        description="选一个从抖音图鉴插画提炼的画风预设，写主体提示词即可生成同版式图片；风格提示词可直接修改，结果只保存在当前页面。"
        actions={<SettingsButton size="sm" className="h-8 w-8" />}
      />

      {status || error ? (
        <div className="shrink-0 space-y-1 border-b border-line bg-panel/60 px-4 py-1.5">
          {status ? (
            <p className="flex items-center gap-1.5 text-[10px] text-ink-3">
              {running ? <Spinner className="h-3 w-3" /> : null}
              {status}
            </p>
          ) : null}
          {error ? (
            <p
              role="alert"
              className="flex items-center gap-2 rounded-lg border border-danger/30 bg-danger-soft/60 px-2.5 py-1.5 text-[10px] text-danger"
            >
              <span className="flex-1">{error}</span>
              <Button
                size="sm"
                variant="ghost"
                className="h-5 shrink-0 px-1.5 text-[9px] text-danger hover:bg-danger/10"
                onClick={() => setError('')}
              >
                <X className="h-3 w-3" />
                关闭
              </Button>
            </p>
          ) : null}
        </div>
      ) : null}

      <div data-app-scroll className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
        <div className="mx-auto max-w-5xl space-y-4 pb-8">
          <section className="rounded-2xl border border-line bg-panel/70 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-ink">选择风格</h2>
                <p className="mt-0.5 text-[11px] text-ink-3">
                  前三套来自抖音图鉴图文，最后一套是汇总通用模板；选中后会填充下方画风提示词。
                </p>
              </div>
              <Badge tone="muted">{preset ? preset.name : '自定义风格'}</Badge>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-5">
              {STYLE_PRESETS.map((item) => {
                const active = presetId === item.id
                return (
                  <button
                    key={item.id}
                    type="button"
                    disabled={running}
                    aria-pressed={active}
                    className={cn(
                      'overflow-hidden rounded-xl border text-left transition-colors disabled:cursor-not-allowed disabled:opacity-60',
                      active
                        ? 'border-accent/60 bg-accent-soft/50 ring-1 ring-accent/30'
                        : 'border-line bg-bg/40 hover:border-ink-3/40 hover:bg-hover',
                    )}
                    onClick={() => selectPreset(item.id)}
                  >
                    <span className="block aspect-[3/4] w-full overflow-hidden bg-subtle">
                      {item.referenceImages[0] ? (
                        <img
                          src={item.referenceImages[0]}
                          alt={item.name}
                          className="h-full w-full object-cover"
                          loading="lazy"
                        />
                      ) : null}
                    </span>
                    <span className="block px-2.5 py-2">
                      <span className="flex items-center gap-1.5 text-xs font-semibold text-ink">
                        {item.name}
                        {active ? <Badge tone="accent">当前</Badge> : null}
                      </span>
                      <span className="mt-1 block text-[10px] leading-4 text-ink-3">{item.description}</span>
                    </span>
                  </button>
                )
              })}

              <button
                type="button"
                disabled={running}
                aria-pressed={presetId === CUSTOM_PRESET_ID}
                className={cn(
                  'flex min-h-[160px] flex-col items-center justify-center gap-2 rounded-xl border border-dashed p-3 text-center transition-colors disabled:cursor-not-allowed disabled:opacity-60',
                  presetId === CUSTOM_PRESET_ID
                    ? 'border-accent/60 bg-accent-soft/50 text-ink ring-1 ring-accent/30'
                    : 'border-line bg-bg/40 text-ink-2 hover:border-ink-3/40 hover:bg-hover',
                )}
                onClick={() => selectPreset(CUSTOM_PRESET_ID)}
              >
                <Palette className="h-5 w-5 text-accent" />
                <span className="text-xs font-semibold">自定义风格</span>
                <span className="text-[10px] leading-4 text-ink-3">不套预设，自己写画风提示词</span>
              </button>
            </div>
          </section>

          <section className="rounded-2xl border border-line bg-panel/70 p-4">
            <h2 className="text-sm font-semibold text-ink">提示词与参数</h2>
            <div className="mt-3 space-y-3">
              <Field
                label="主体提示词"
                htmlFor="style-subject"
                hint="只填一个名词（如：龙眼）即可，开启下方自动补全会按当前风格补全图鉴模块；写带标点的长句时原样使用。"
              >
                <Textarea
                  id="style-subject"
                  rows={3}
                  value={subject}
                  disabled={running}
                  placeholder="例：龙眼（也可以写：江南水八仙图鉴，莲藕、菱角、荸荠、芡实）"
                  onChange={(event) => setSubject(event.target.value)}
                />
                <label className="flex cursor-pointer items-center gap-2 text-[11px] text-ink-2">
                  <input
                    type="checkbox"
                    checked={autoExpand}
                    disabled={running}
                    className="h-3.5 w-3.5 accent-[var(--accent)]"
                    onChange={(event) => setAutoExpand(event.target.checked)}
                  />
                  单主体自动补全（一个名词自动补成图鉴模块清单）
                </label>
                {expandedSubject !== subject.trim() ? (
                  <p className="rounded-lg border border-line bg-bg/40 px-2.5 py-1.5 text-[11px] leading-5 text-ink-3">
                    将使用：{expandedSubject}
                  </p>
                ) : null}
              </Field>

              <Field label="画风提示词" htmlFor="style-prompt" hint="可基于预设继续改；画风段会放在最终提示词最前面。">
                <Textarea
                  id="style-prompt"
                  rows={6}
                  value={stylePrompt}
                  disabled={running}
                  placeholder="复古博物图鉴插画，米黄色做旧纸张底……"
                  onChange={(event) => setStylePrompt(event.target.value)}
                />
              </Field>

              <Field label="负向提示词" htmlFor="style-negative" hint="通过 negative_prompt 单独传给图片端点。">
                <Textarea
                  id="style-negative"
                  rows={2}
                  value={negativePrompt}
                  disabled={running}
                  onChange={(event) => setNegativePrompt(event.target.value)}
                />
              </Field>

              <div className="grid gap-3 sm:grid-cols-3">
                <Field label="尺寸" htmlFor="style-size">
                  <Select
                    id="style-size"
                    value={size}
                    disabled={running}
                    onChange={(event) => setSize(event.target.value as StyleSize)}
                  >
                    {STYLE_SIZES.map((item) => (
                      <option key={item.value} value={item.value}>
                        {item.label}
                      </option>
                    ))}
                  </Select>
                </Field>

                <Field label="张数" htmlFor="style-count">
                  <Select
                    id="style-count"
                    value={String(count)}
                    disabled={running}
                    onChange={(event) => setCount(Number(event.target.value))}
                  >
                    {[1, 2, 3, 4].map((value) => (
                      <option key={value} value={value}>
                        {value} 张
                      </option>
                    ))}
                  </Select>
                </Field>

                <div className="flex flex-col gap-1.5">
                  <span className="text-xs font-medium text-ink">参考图锁定画风</span>
                  <label className="flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-line bg-bg/80 px-3 text-[12px] text-ink-2">
                    <input
                      type="checkbox"
                      checked={useReference}
                      disabled={running || !preset}
                      className="h-3.5 w-3.5 accent-[var(--accent)]"
                      onChange={(event) => setUseReference(event.target.checked)}
                    />
                    {preset ? '带入预设参考图' : '自定义风格无参考图'}
                  </label>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="primary"
                  size="md"
                  loading={running}
                  leftIcon={<ImageIcon className="h-4 w-4" />}
                  disabled={running}
                  onClick={() => void run()}
                >
                  {running ? '生成中…' : `生成${count > 1 ? ` ${count} 张` : ''}`}
                </Button>
                {running ? (
                  <Button variant="secondary" size="md" leftIcon={<Square className="h-3.5 w-3.5" />} onClick={stop}>
                    停止
                  </Button>
                ) : null}
                <Button variant="ghost" size="md" disabled={!composedPrompt} onClick={() => void copyPrompt()}>
                  复制完整提示词
                </Button>
                <span className="text-[10px] text-ink-3">
                  当前模型：{ENDPOINTS.image.model || '未配置'} · {size}
                </span>
              </div>

              {composedPrompt ? (
                <details className="rounded-xl border border-line bg-bg/40 px-3 py-2">
                  <summary className="cursor-pointer text-[11px] font-medium text-ink-2">查看最终提示词</summary>
                  <pre className="mt-2 max-h-60 overflow-auto whitespace-pre-wrap break-words font-sans text-[11px] leading-5 text-ink-2">
                    {composedPrompt}
                  </pre>
                </details>
              ) : null}
            </div>
          </section>

          <section className="rounded-2xl border border-line bg-panel/70 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-ink">生成结果</h2>
                <p className="mt-0.5 text-[11px] text-ink-3">
                  点击图片查看大图；图内中文标注由模型生成，可能出现错字，按需重生成或后期修正。
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Badge tone="muted">{finishedImages.length} 张完成</Badge>
                <Button
                  size="sm"
                  variant="secondary"
                  leftIcon={<Download className="h-3.5 w-3.5" />}
                  disabled={finishedImages.length === 0}
                  onClick={() => void downloadAll()}
                >
                  下载全部 ZIP
                </Button>
              </div>
            </div>

            {results.length === 0 ? (
              <div className="mt-3">
                <EmptyState
                  icon={<ImageIcon className="h-5 w-5" />}
                  title="还没有生成结果"
                  description="选一个风格、填好主体提示词后点「生成」，出图会显示在这里。"
                />
              </div>
            ) : (
              <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                {results.map((item, index) => (
                  <div key={item.id} className="overflow-hidden rounded-xl border border-line bg-bg/50">
                    <div className="relative aspect-[3/4] bg-bg">
                      {item.dataUrl ? (
                        <button
                          type="button"
                          className="group block h-full w-full cursor-zoom-in"
                          title={item.partial ? '生成中预览' : '查看大图'}
                          onClick={() => !item.partial && openResult(item.id)}
                        >
                          <img
                            src={item.dataUrl}
                            alt={`${item.presetName} 第 ${index + 1} 张`}
                            className="h-full w-full object-contain"
                          />
                          {item.partial ? (
                            <span className="absolute top-1.5 left-1.5 rounded-full bg-black/60 px-2 py-0.5 text-[9px] text-white">
                              生成中预览
                            </span>
                          ) : (
                            <span className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/0 opacity-0 transition group-hover:bg-black/20 group-hover:opacity-100">
                              <span className="rounded-full bg-black/55 px-2.5 py-1 text-[10px] text-white backdrop-blur">
                                查看大图
                              </span>
                            </span>
                          )}
                        </button>
                      ) : (
                        <div className="flex h-full flex-col items-center justify-center gap-1.5 text-[11px] text-ink-3">
                          <Spinner className="h-4 w-4" />
                          生成中…
                        </div>
                      )}
                    </div>
                    <div className="flex items-center justify-between gap-2 px-2.5 py-2">
                      <span className="truncate text-[11px] text-ink-2">
                        {item.presetName} · {index + 1}
                      </span>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-6 shrink-0 px-1.5 text-[10px]"
                        disabled={!item.dataUrl || item.partial}
                        leftIcon={<Download className="h-3 w-3" />}
                        onClick={() => downloadResult(item, index)}
                      >
                        下载
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>

      <footer className="shrink-0 border-t border-line bg-panel/80 px-4 py-1.5 text-[9px] text-ink-3">
        风格参考来自公开抖音图文，仅用于学习画风；生成结果请自行检查文字与事实内容。
      </footer>
    </div>
  )
}
