import { ClipboardPaste, Sparkles } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Badge, Button, Field, Input, Modal, Spinner, Textarea } from '@/components/ui'
import { type CharacterImport, IMPORT_SAMPLE, MAX_IMPORT_SHOTS, parseCharacterImport } from '@/lib/characters'
import { analyzeNote } from '@/lib/characters/analyze'
import { ENDPOINTS, isEndpointConfigured } from '@/lib/endpoints'
import { messageOf } from '@/lib/errors'
import { extractXhsNote } from '@/lib/xhs'
import { useEndpoints } from '@/store/endpointStore'

type Phase = 'idle' | 'extracting' | 'analyzing'

interface ImportDialogProps {
  onClose: () => void
  onParsed: (data: CharacterImport) => void
}

export function ImportDialog({ onClose, onParsed }: ImportDialogProps) {
  const [url, setUrl] = useState('')
  const [phase, setPhase] = useState<Phase>('idle')
  const [error, setError] = useState<string | null>(null)
  const [manualRaw, setManualRaw] = useState('')

  const controllerRef = useRef<AbortController | null>(null)
  const mountedRef = useRef(true)
  const configured = isEndpointConfigured(useEndpoints().text)
  const busy = phase !== 'idle'

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      controllerRef.current?.abort()
    }
  }, [])

  const close = () => {
    controllerRef.current?.abort()
    onClose()
  }

  const handleAnalyze = async () => {
    setError(null)

    const link = url.trim()
    if (!link) {
      setError('先粘贴小红书分享链接')
      return
    }
    if (!configured) {
      setError('先在「设置」或 .env 配置文本端点与模型')
      return
    }

    const normalized = /^https?:\/\//i.test(link) ? link : `https://${link}`
    const controller = new AbortController()
    controllerRef.current?.abort()
    controllerRef.current = controller

    try {
      setPhase('extracting')
      const note = await extractXhsNote(normalized, controller.signal)
      if (!mountedRef.current) return

      setPhase('analyzing')
      const data = await analyzeNote(note, {
        endpoint: { baseUrl: ENDPOINTS.text.baseUrl, apiKey: ENDPOINTS.text.apiKey },
        model: ENDPOINTS.text.model,
        signal: controller.signal,
      })
      if (!mountedRef.current) return

      onParsed(data)
    } catch (cause) {
      if (!mountedRef.current || controller.signal.aborted) return
      setError(messageOf(cause))
    } finally {
      if (mountedRef.current && controllerRef.current === controller) {
        controllerRef.current = null
        setPhase('idle')
      }
    }
  }

  const handleManualParse = () => {
    setError(null)
    if (!manualRaw.trim()) {
      setError('先粘贴分析 JSON')
      return
    }

    try {
      onParsed(parseCharacterImport(manualRaw))
    } catch (cause) {
      setError(messageOf(cause))
    }
  }

  return (
    <Modal
      open
      title="从链接提取角色卡"
      description="粘贴小红书链接，自动读取配图并提取角色比例、色板与画风。"
      onClose={close}
      widthClassName="max-w-xl"
      footer={
        <>
          <Button variant="ghost" onClick={close}>
            取消
          </Button>
          <Button
            variant="primary"
            onClick={() => void handleAnalyze()}
            loading={busy}
            disabled={!url.trim() || !configured}
            leftIcon={<Sparkles className="h-3.5 w-3.5" />}
          >
            {busy ? '分析中…' : '读取并提取'}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="小红书分享链接" htmlFor="xhs-url" hint="支持 xhslink.cn、xhslink.com 与 xiaohongshu.com">
          <Input
            id="xhs-url"
            value={url}
            onChange={(event) => setUrl(event.target.value)}
            placeholder="https://xhslink.cn/o/..."
            autoComplete="off"
            spellCheck={false}
            autoFocus
            disabled={busy}
          />
        </Field>

        {!configured ? (
          <p className="rounded-xl border border-warn/35 bg-warn-soft px-3 py-2 text-xs text-warn">
            文本端点未配置：请在「设置」或 .env 配置文本端点与模型。
          </p>
        ) : null}

        {error ? (
          <p className="rounded-xl border border-danger/35 bg-danger-soft px-3 py-2 text-xs text-danger">{error}</p>
        ) : null}

        {busy ? (
          <div className="space-y-2 rounded-xl border border-line bg-bg/60 px-3.5 py-3">
            <div className="flex items-center gap-2 text-xs text-ink">
              <Spinner className="h-3.5 w-3.5" />
              {phase === 'extracting' ? '第 1/2 步：读取笔记与配图…' : '第 2/2 步：多模态视觉提取角色设定…'}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge tone={phase === 'extracting' ? 'accent' : 'success'}>1 读取笔记</Badge>
              <Badge tone={phase === 'analyzing' ? 'accent' : 'muted'}>2 视觉分析</Badge>
              <Badge>3 确认保存</Badge>
            </div>
          </div>
        ) : null}

        <details className="rounded-xl border border-line bg-bg/50 px-3.5 py-2.5">
          <summary className="cursor-pointer text-xs text-ink-2">离线或静态环境：手动粘贴 JSON</summary>
          <div className="mt-2.5 space-y-2.5">
            <Textarea
              value={manualRaw}
              onChange={(event) => setManualRaw(event.target.value)}
              placeholder={'{\n  "character": {...},\n  "style": "...",\n  "shots": [...]\n}'}
              className="min-h-36 font-mono text-[11px] leading-5"
              spellCheck={false}
            />
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" variant="secondary" onClick={handleManualParse} disabled={!manualRaw.trim()}>
                解析 JSON
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setManualRaw(IMPORT_SAMPLE)}
                leftIcon={<ClipboardPaste className="h-3.5 w-3.5" />}
              >
                填入示例
              </Button>
              <span className="text-[11px] text-ink-3">最多 {MAX_IMPORT_SHOTS} 个镜头</span>
            </div>
          </div>
        </details>
      </div>
    </Modal>
  )
}
