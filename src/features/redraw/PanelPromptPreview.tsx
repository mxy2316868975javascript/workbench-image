import { X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Button } from '@/components/ui'
import { copyText } from '@/lib/clipboard'

export interface PanelPromptPreviewProps {
  title: string
  prompt: string
  onClose: () => void
}

/** 只读提示词预览弹层：展示最终拼装结果，方便生成前核对导演字段是否进入提示词。 */
export function PanelPromptPreview({ title, prompt, onClose }: PanelPromptPreviewProps) {
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  useEffect(() => {
    if (!copied) return
    const timer = window.setTimeout(() => setCopied(false), 1500)
    return () => window.clearTimeout(timer)
  }, [copied])

  async function handleCopy() {
    if (await copyText(prompt)) setCopied(true)
  }

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: 点击遮罩关闭预览弹层，Escape 关闭已在 useEffect 处理
    <div
      className="rdx-modal-overlay"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div className="rdx-modal" role="dialog" aria-modal="true" aria-label={title}>
        <header className="rdx-modal-head">
          <div className="rdx-modal-title">
            <b>{title}</b>
            <span className="rdx-hint">共 {Array.from(prompt).length} 字</span>
          </div>
          <div className="rdx-actions-row">
            <Button size="sm" variant="secondary" onClick={() => void handleCopy()}>
              {copied ? '已复制' : '复制提示词'}
            </Button>
            <button type="button" className="rdx-icon-btn" aria-label="关闭提示词预览" onClick={onClose}>
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </header>
        <pre className="rdx-prompt-preview">{prompt}</pre>
      </div>
    </div>
  )
}
