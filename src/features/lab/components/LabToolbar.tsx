import { ArrowRight, Play, RotateCcw, Sparkles, Square } from 'lucide-react'
import { motion } from 'motion/react'
import { Link, useNavigate } from 'react-router-dom'
import { Badge, Button } from '@/components/ui'
import { Elapsed } from '@/components/workflow/Elapsed'
import { cn } from '@/lib/cn'
import { ENDPOINTS, isEndpointConfigured } from '@/lib/endpoints'
import { canGenerateStoryboard, getContentPages, useLabFlowStore } from '../useLabFlowStore'
import type { LabSessionSaveState } from '../useLabSession'
import { LAB_NODE_DEFINITIONS } from '../workflow/definitions'
import { StatusDot } from '../workflow/StatusDot'

interface LabToolbarProps {
  onRequestReset: () => void
  saveState: LabSessionSaveState
  saveError: string | null
}

export function LabToolbar({ onRequestReset, saveState, saveError }: LabToolbarProps) {
  const state = useLabFlowStore()
  const navigate = useNavigate()
  const textConfigured = isEndpointConfigured(ENDPOINTS.text)
  const pages = getContentPages(state)
  const hasWork = Boolean(state.link || state.note || state.content || state.project)
  const active = state.flow.active
  const activeNode = active ? state.flow.nodes[active] : null
  const activeDefinition = active ? LAB_NODE_DEFINITIONS[active] : null
  const runningSubstep = activeNode?.substeps.find((substep) => substep.status === 'running') ?? null
  const canGenerate = canGenerateStoryboard(state)

  const statusText = state.running
    ? `${activeDefinition?.title ?? '工作流'}${runningSubstep ? ` · ${runningSubstep.label}` : ''}`
    : state.project
      ? `已创建《${state.project.name}》`
      : state.content
        ? `内容已就绪，可生成分镜（${pages.length} 页）`
        : state.note
          ? `已读取《${state.note.title || '未命名笔记'}》`
          : '粘贴链接或手动文案开始'
  // 只在大阶段切换时淡入，避免子步骤文案频繁闪动。
  const statusPhase = state.running
    ? 'running'
    : state.project
      ? 'project'
      : state.content
        ? 'content'
        : state.note
          ? 'note'
          : 'empty'

  return (
    <header className="shrink-0 border-b border-line bg-panel/80 px-4 py-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-base font-semibold text-ink">创作工作流</h1>
            <Badge tone="accent">节点流程</Badge>
            {saveState === 'failed' ? (
              <span title={saveError ?? '保存到本机失败'}>
                <Badge tone="danger">保存失败</Badge>
              </span>
            ) : saveState === 'saved' ? (
              <Badge tone="muted">已存本机</Badge>
            ) : null}
            {!textConfigured ? <Badge tone="warn">文本模型未配置</Badge> : null}
          </div>
          <p className="mt-0.5 hidden text-[11px] text-ink-3 sm:block">
            从小红书图文到两格分镜，按节点推进；点节点查看详情和子步骤。
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {state.running ? (
            <>
              <div
                aria-live="polite"
                className="flex max-w-[320px] items-center gap-2 rounded-xl border border-accent/30 bg-accent-soft px-3 py-1.5 text-[11px] text-accent"
              >
                <StatusDot status="running" />
                <motion.span
                  key={statusPhase}
                  className="truncate"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ duration: 0.12 }}
                >
                  {statusText}
                </motion.span>
                {runningSubstep?.total && runningSubstep.done !== null ? (
                  <span className="shrink-0 font-mono tabular-nums">
                    {runningSubstep.done}/{runningSubstep.total}
                  </span>
                ) : null}
                <Elapsed startedAt={activeNode?.startedAt ?? null} className="shrink-0 font-mono tabular-nums" />
              </div>
              <Button size="sm" onClick={state.stop} leftIcon={<Square className="h-3.5 w-3.5" />}>
                停止
              </Button>
            </>
          ) : (
            <div
              aria-live="polite"
              className={cn(
                'hidden max-w-[360px] truncate rounded-xl border border-line bg-subtle px-3 py-1.5 text-[11px] text-ink-2 md:block',
              )}
            >
              <motion.span
                key={statusPhase}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.12 }}
              >
                {statusText}
              </motion.span>
            </div>
          )}

          {!state.running && state.project ? (
            <Button
              size="sm"
              variant="primary"
              onClick={() => navigate('/image')}
              leftIcon={<ArrowRight className="h-3.5 w-3.5" />}
            >
              打开漫画
            </Button>
          ) : null}

          {!state.running && !state.project ? (
            state.content ? (
              <Button
                size="sm"
                variant="primary"
                disabled={!canGenerate}
                onClick={() => void state.generate()}
                leftIcon={<Play className="h-3.5 w-3.5" />}
              >
                生成分镜
              </Button>
            ) : (
              <Button
                size="sm"
                variant="primary"
                disabled={!state.link.trim()}
                onClick={() => void state.parse()}
                leftIcon={<Sparkles className="h-3.5 w-3.5" />}
              >
                解析链接
              </Button>
            )
          ) : null}

          {hasWork && !state.running ? (
            <Button size="sm" variant="ghost" onClick={onRequestReset} leftIcon={<RotateCcw className="h-3.5 w-3.5" />}>
              重新开始
            </Button>
          ) : null}

          <Link to="/image" className="hidden text-[11px] font-medium text-ink-3 hover:text-ink sm:block">
            已有项目 →
          </Link>
        </div>
      </div>
    </header>
  )
}
