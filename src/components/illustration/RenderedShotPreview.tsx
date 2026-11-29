/**
 * 成品预览：把 AI 插画层和母版文案（标题 / 核心观点 / 标注）合成后展示。
 * 之前只有导出 zip 时才合成，界面里一直显示无字原图。
 */
import { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { illustrationStore } from '../../store/illustrationStore'
import { Modal } from '../ui'

function useRenderedShot(shotId: string, revision: string) {
  const [url, setUrl] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [tick, setTick] = useState(0)

  useEffect(() => {
    let cancelled = false
    let objectUrl = ''
    setLoading(true)
    setError('')
    illustrationStore
      .renderShot(shotId)
      .then((blob) => {
        if (cancelled) return
        objectUrl = URL.createObjectURL(blob)
        setUrl(objectUrl)
      })
      .catch((err) => {
        if (cancelled) return
        setUrl('')
        setError(err instanceof Error ? err.message : String(err))
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [shotId, revision, tick])

  return { url, error, loading, retry: () => setTick((value) => value + 1) }
}

export function RenderedShotThumb({
  shotId,
  revision,
  className = '',
}: {
  shotId: string
  revision: string
  className?: string
}) {
  const { url, error, loading } = useRenderedShot(shotId, revision)
  if (url) return <img src={url} alt="成品预览" className={className} />
  return (
    <div className={`flex flex-col items-center justify-center gap-1 text-[10px] text-ink-3 ${className}`}>
      {loading ? (
        <>
          <Loader2 className="h-4 w-4 animate-spin" />
          合成文案中
        </>
      ) : (
        <span className="px-1 text-center">{error || '成品渲染失败'}</span>
      )}
    </div>
  )
}

export function ComposedShotModal({
  open,
  shotId,
  revision,
  onClose,
}: {
  open: boolean
  shotId: string
  revision: string
  onClose: () => void
}) {
  return (
    <Modal open={open} onClose={onClose} title="成品预览" width="max-w-5xl">
      {open ? <ComposedShotBody shotId={shotId} revision={revision} /> : null}
    </Modal>
  )
}

function ComposedShotBody({ shotId, revision }: { shotId: string; revision: string }) {
  const { url, error, loading, retry } = useRenderedShot(shotId, revision)
  if (url) {
    return (
      <div className="p-3">
        <img src={url} alt="成品预览" className="mx-auto max-h-[72vh] w-auto rounded-lg border border-line object-contain" />
        <p className="mt-2 text-center text-[10px] text-ink-3">
          这是最终交付的样子：插画来自 AI，标题、核心观点和标注由母版合成。
        </p>
      </div>
    )
  }
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-4 py-16 text-[11px] text-ink-3">
      {loading ? (
        <>
          <Loader2 className="h-5 w-5 animate-spin" />
          正在合成文案…
        </>
      ) : (
        <>
          <span>{error || '成品渲染失败'}</span>
          <button type="button" onClick={retry} className="cursor-pointer text-accent hover:underline">
            重试
          </button>
        </>
      )}
    </div>
  )
}
