/** 独立生图页：左侧结果画布，右侧提示词与参数栏。 */

import { History, Sparkles } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Badge, Button, Spinner } from '@/components/ui'
import { useImageStream } from '@/hooks/useImageStream'
import { buildDrawRequest } from '@/lib/draw/request'
import { ENDPOINTS, isEndpointConfigured } from '@/lib/endpoints'
import { messageOf } from '@/lib/errors'
import { dataUrlToBlob } from '@/lib/image-data'
import { downloadImageBlob } from '@/lib/image-source'
import { imageToDataUrl } from '@/lib/openai'
import { downloadBlob } from '@/lib/zip'
import { useAppStore } from '@/store/appStore'
import { HistoryDialog } from './components/HistoryDialog'
import { PromptPanel } from './components/PromptPanel'
import { ResultCanvas } from './components/ResultCanvas'
import { useDrawStore } from './useDrawStore'

export function DrawPage() {
  const form = useDrawStore((state) => state.form)
  const references = useDrawStore((state) => state.references)
  const history = useDrawStore((state) => state.history)
  const historyLoading = useDrawStore((state) => state.historyLoading)
  const selected = useDrawStore((state) => state.selected)
  const selectedLoading = useDrawStore((state) => state.selectedLoading)
  const saving = useDrawStore((state) => state.saving)
  const storeError = useDrawStore((state) => state.error)
  const init = useDrawStore((state) => state.init)
  const dispose = useDrawStore((state) => state.dispose)
  const setForm = useDrawStore((state) => state.setForm)
  const addReferences = useDrawStore((state) => state.addReferences)
  const addReferenceFromSource = useDrawStore((state) => state.addReferenceFromSource)
  const removeReference = useDrawStore((state) => state.removeReference)
  const saveGeneration = useDrawStore((state) => state.saveGeneration)
  const loadGeneration = useDrawStore((state) => state.loadGeneration)
  const reuseGeneration = useDrawStore((state) => state.reuseGeneration)
  const continueFromGeneration = useDrawStore((state) => state.continueFromGeneration)
  const deleteGeneration = useDrawStore((state) => state.deleteGeneration)
  const clearHistory = useDrawStore((state) => state.clearHistory)
  const clearSelection = useDrawStore((state) => state.clearSelection)
  const clearError = useDrawStore((state) => state.clearError)

  const stream = useImageStream()
  const pushToast = useAppStore((state) => state.pushToast)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [dismissedError, setDismissedError] = useState<string | null>(null)

  const endpointReady = isEndpointConfigured(ENDPOINTS.image)
  const error = stream.error ?? storeError

  useEffect(() => {
    void init()
    return () => dispose()
  }, [init, dispose])

  const handleGenerate = async () => {
    setDismissedError(null)
    const formAtStart = form
    const referencesAtStart = references
    const startedAt = Date.now()
    try {
      const request = buildDrawRequest({
        form: formAtStart,
        references: referencesAtStart.map((reference) => ({
          dataUrl: reference.dataUrl,
          name: reference.name,
          mimeType: reference.blob.type,
        })),
        model: ENDPOINTS.image.model,
        refMode: ENDPOINTS.image.refMode,
      })

      clearSelection()
      const result = await stream.start({ baseUrl: ENDPOINTS.image.baseUrl }, request, { logLabel: '独立生图' })
      if (!result) return

      const sources = result.images
        .map((image) => imageToDataUrl(image))
        .filter((source): source is string => Boolean(source))
      if (sources.length === 0) {
        pushToast('error', '端点没有返回可用图片')
        return
      }

      await saveGeneration({
        form: formAtStart,
        model: ENDPOINTS.image.model,
        elapsedMs: Date.now() - startedAt,
        references: referencesAtStart,
        sources,
      })
    } catch (cause) {
      pushToast('error', messageOf(cause))
    }
  }

  const handleDownload = async (source: string, index: number) => {
    try {
      const blob = source.startsWith('data:image/') ? dataUrlToBlob(source) : await downloadImageBlob(source)
      const extension = blob.type === 'image/jpeg' ? 'jpg' : blob.type === 'image/webp' ? 'webp' : 'png'
      downloadBlob(blob, `draw-${Date.now()}-${index + 1}.${extension}`)
    } catch (cause) {
      pushToast('error', `下载失败：${messageOf(cause)}`)
    }
  }

  const handleViewHistory = async (id: string) => {
    const ok = await loadGeneration(id)
    if (ok) setHistoryOpen(false)
  }

  const handleReuseHistory = async (id: string) => {
    const ok = await reuseGeneration(id)
    if (ok) setHistoryOpen(false)
  }

  const handleContinueHistory = async (id: string) => {
    const ok = await continueFromGeneration(id)
    if (ok) setHistoryOpen(false)
  }

  const handleUseAsReference = async (source: string, index: number) => {
    const ok = await addReferenceFromSource({ source, name: `生成结果 ${index + 1}` })
    if (ok) document.getElementById('draw-prompt')?.focus()
  }

  const showError = error && dismissedError !== error

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden">
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-line bg-panel/80 px-4 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <Sparkles className="h-4 w-4 shrink-0 text-accent" />
          <h1 className="shrink-0 text-sm font-semibold text-ink">独立生图</h1>
          <Badge tone={endpointReady ? 'success' : 'warn'} className="max-w-40 truncate">
            {ENDPOINTS.image.model || '图片模型未配'}
          </Badge>
          {saving ? (
            <span className="flex items-center gap-1.5 text-[11px] text-ink-3">
              <Spinner className="h-3 w-3" /> 保存中
            </span>
          ) : null}
        </div>

        <Button
          size="sm"
          variant="secondary"
          leftIcon={<History className="h-3.5 w-3.5" />}
          onClick={() => setHistoryOpen(true)}
        >
          历史{history.length > 0 ? ` ${history.length}` : ''}
        </Button>
      </header>

      {showError ? (
        <div
          role="alert"
          className="flex shrink-0 items-start justify-between gap-3 border-b border-danger/30 bg-danger-soft px-4 py-2 text-xs leading-5 text-danger"
        >
          <span className="min-w-0 break-words">{error}</span>
          <button
            type="button"
            className="shrink-0 cursor-pointer rounded px-1.5 py-0.5 text-[11px] text-danger/80 transition-colors hover:bg-danger/10 hover:text-danger"
            onClick={() => {
              setDismissedError(error)
              clearError()
            }}
          >
            关闭
          </button>
        </div>
      ) : null}

      <div className="flex min-h-0 flex-1 flex-col overflow-hidden lg:flex-row">
        <section className="min-h-0 flex-1 overflow-hidden">
          <ResultCanvas
            status={stream.status}
            partials={stream.partials}
            images={stream.images}
            selected={selected}
            selectedLoading={selectedLoading}
            onReuseHistory={() => {
              if (selected) void handleReuseHistory(selected.generation.id)
            }}
            onExitHistory={clearSelection}
            onDownload={(source, index) => void handleDownload(source, index)}
            onUseAsReference={(source, index) => void handleUseAsReference(source, index)}
          />
        </section>

        <aside className="flex min-h-0 w-full shrink-0 flex-col overflow-hidden border-t border-line bg-panel/60 max-lg:max-h-[55vh] lg:w-[380px] lg:border-t-0 lg:border-l">
          <PromptPanel
            form={form}
            references={references}
            streaming={stream.isStreaming}
            saving={saving}
            endpointReady={endpointReady}
            onChange={setForm}
            onAddReferences={addReferences}
            onRemoveReference={removeReference}
            onGenerate={() => void handleGenerate()}
            onStop={stream.stop}
          />
        </aside>
      </div>

      <HistoryDialog
        open={historyOpen}
        history={history}
        loading={historyLoading}
        selectedId={selected?.generation.id ?? null}
        onClose={() => setHistoryOpen(false)}
        onView={(id) => void handleViewHistory(id)}
        onReuse={(id) => void handleReuseHistory(id)}
        onContinue={(id) => void handleContinueHistory(id)}
        onDelete={(id) => void deleteGeneration(id)}
        onClear={() => void clearHistory()}
      />
    </div>
  )
}
