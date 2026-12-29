import { Check, Copy, History, Plus, Sparkles, Workflow } from 'lucide-react'
import { useState } from 'react'
import { SettingsButton } from '@/app/layout/SettingsButton'
import { Badge, Button, PageHeader } from '@/components/ui'
import { ArticleCopyDialog, RedrawWorkbench } from '@/features/redraw'
import { useRedrawWorkflow } from '@/features/redraw/useRedrawWorkflow'
import { copyText } from '@/lib/clipboard'
import { WorkflowGuide } from './workflow/WorkflowGuide'
import { PROMPT_TEMPLATE, WORKFLOW_STEPS } from './workflow/workflowData'

export function WorkflowPage() {
  const [copied, setCopied] = useState(false)
  const [articleOpen, setArticleOpen] = useState(false)
  const historyCount = useRedrawWorkflow((state) => state.history.length)
  const openHistoryDrawer = useRedrawWorkflow((state) => state.openHistoryDrawer)
  const createWorkflow = useRedrawWorkflow((state) => state.createWorkflow)
  const createWorkflowFromSentence = useRedrawWorkflow((state) => state.createWorkflowFromSentence)
  const characterContext = useRedrawWorkflow((state) =>
    [state.draft.characterLabel, state.draft.characterName, state.draft.characterDescription]
      .map((value) => value.trim())
      .filter((value, index, list) => Boolean(value) && list.indexOf(value) === index)
      .join('\n'),
  )
  const workflowBusy = useRedrawWorkflow(
    (state) =>
      state.parsing ||
      state.ocrBusy ||
      state.briefBusy ||
      state.seriesPlanBusy ||
      state.publishBusy ||
      state.tagBusy ||
      state.generating ||
      state.composing ||
      state.exporting,
  )

  async function copyPrompt() {
    const ok = await copyText(PROMPT_TEMPLATE)
    if (!ok) return
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1600)
  }

  return (
    <div className="flex min-h-full flex-col">
      <PageHeader
        icon={<Workflow className="h-4 w-4" />}
        title="双格图文工作流"
        badges={
          <>
            <Badge tone="accent">复古图鉴版</Badge>
            <Badge tone="info">操作台</Badge>
            <Badge tone="muted">{WORKFLOW_STEPS.length} 步</Badge>
            <Badge tone="muted">gpt-image-2.6</Badge>
          </>
        }
        description="贴链接 → 自动识别版式并拆解为两格文案 → 选形象 → 生成单格 → 固定模板合成 → 质检 → 导出全流程交付包。"
        actions={
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="primary"
              disabled={workflowBusy}
              leftIcon={<Plus className="h-3.5 w-3.5" />}
              onClick={() => void createWorkflow()}
            >
              新建工作流
            </Button>
            <Button
              size="sm"
              variant="secondary"
              disabled={workflowBusy}
              leftIcon={<Sparkles className="h-3.5 w-3.5" />}
              onClick={() => setArticleOpen(true)}
            >
              一句话起稿
            </Button>
            <Button
              size="sm"
              variant="secondary"
              leftIcon={<History className="h-3.5 w-3.5" />}
              onClick={openHistoryDrawer}
            >
              历史记录{historyCount > 0 ? ` ${historyCount}` : ''}
            </Button>
            <Button
              size="sm"
              variant="secondary"
              leftIcon={copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              onClick={() => void copyPrompt()}
            >
              {copied ? '已复制提示词' : '复制提示词模板'}
            </Button>
            <SettingsButton className="h-8 w-8" />
          </div>
        }
      />

      <RedrawWorkbench />

      <ArticleCopyDialog
        open={articleOpen}
        onClose={() => setArticleOpen(false)}
        characterContext={characterContext}
        onConfirm={createWorkflowFromSentence}
      />

      <section className="mx-auto w-full max-w-[1420px] px-6 pb-12 pt-8">
        <details className="overflow-hidden rounded-2xl border border-line bg-panel">
          <summary className="cursor-pointer select-none px-4 py-3 text-xs font-medium text-ink-2 hover:text-ink">
            流程手册（静态说明 · {WORKFLOW_STEPS.length} 步 · 参数总表 · 提示词模板 · 常见坑）
          </summary>
          <div className="border-t border-line">
            <WorkflowGuide />
          </div>
        </details>
      </section>
    </div>
  )
}
