import '@xyflow/react/style.css'
import './workflow/workflow.css'
import { TriangleAlert } from 'lucide-react'
import { MotionConfig, motion } from 'motion/react'
import { useEffect, useState } from 'react'
import { Button, Modal } from '@/components/ui'
import { CharacterPicker } from './components/CharacterPicker'
import { LabToolbar } from './components/LabToolbar'
import { useLabFlowStore } from './useLabFlowStore'
import { useLabSession } from './useLabSession'
import { EASE_OUT, MOTION } from './workflow/motionModel'
import { NodeInspector } from './workflow/NodeInspector'
import { WorkflowCanvas } from './workflow/WorkflowCanvas'

function FlowStatusStrip() {
  const error = useLabFlowStore((state) => state.error)
  const warnings = useLabFlowStore((state) => state.warnings)
  const selectNode = useLabFlowStore((state) => state.selectNode)

  if (!error && warnings.length === 0) return null

  return (
    <motion.div
      className="flex shrink-0 flex-wrap items-center gap-2 border-b border-line px-4 py-1.5"
      initial={{ opacity: 0, y: -4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.15, ease: 'easeOut' }}
    >
      {error ? (
        <p
          role="alert"
          title={error}
          className="min-w-0 flex-1 truncate rounded-lg border border-danger/35 bg-danger-soft px-3 py-1 text-[11px] text-danger"
        >
          {error}
        </p>
      ) : null}
      {warnings.length > 0 ? (
        <button
          type="button"
          onClick={() => selectNode('vision')}
          className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-warn/35 bg-warn-soft px-2.5 py-1 text-[11px] font-medium text-warn transition-colors hover:bg-warn/20"
        >
          <TriangleAlert className="h-3 w-3" />
          解析提示（{warnings.length}）· 查看
        </button>
      ) : null}
    </motion.div>
  )
}

/** 恢复、停止、保存等提示固定在页面底部，紧贴全局 footer 上方。 */
function FlowNoticeBar() {
  const notice = useLabFlowStore((state) => state.notice)
  if (!notice) return null

  return (
    <div role="status" aria-live="polite" className="shrink-0 border-t border-line bg-panel/95 px-4 py-1.5">
      <p title={notice} className="truncate text-[11px] text-ink-3">
        {notice}
      </p>
    </div>
  )
}

export function LabPage() {
  const [resetOpen, setResetOpen] = useState(false)
  const { hydrating, saveState, saveError, restored } = useLabSession()
  const characters = useLabFlowStore((state) => state.characters)
  const charactersError = useLabFlowStore((state) => state.charactersError)
  const charactersLoading = useLabFlowStore((state) => state.charactersLoading)
  const content = useLabFlowStore((state) => state.content)
  const loadCharacters = useLabFlowStore((state) => state.loadCharacters)
  const selectedCardId = useLabFlowStore((state) => state.selectedCardId)
  const selectedCandidateId = useLabFlowStore((state) => state.selectedCandidateId)
  const selectCandidate = useLabFlowStore((state) => state.selectCandidate)
  const pickerOpen = useLabFlowStore((state) => state.pickerOpen)
  const closePicker = useLabFlowStore((state) => state.closePicker)
  const selectCard = useLabFlowStore((state) => state.selectCard)
  const reset = useLabFlowStore((state) => state.reset)

  useEffect(() => {
    // 先恢复会话再读角色库，角色卡子步骤才能基于恢复后的 content 更新。
    if (!hydrating) void loadCharacters()
  }, [hydrating, loadCharacters])

  useEffect(() => () => useLabFlowStore.getState().stop(), [])

  if (hydrating) {
    return (
      <div className="grid h-full place-items-center">
        <p className="text-xs text-ink-3">恢复上次创作…</p>
      </div>
    )
  }

  return (
    <MotionConfig reducedMotion="user" transition={{ duration: MOTION.base, ease: EASE_OUT }}>
      <div className="lab-motion flex h-full min-h-0 flex-col overflow-hidden">
        <LabToolbar onRequestReset={() => setResetOpen(true)} saveState={saveState} saveError={saveError} />
        <FlowStatusStrip />

        <div data-app-scroll className="flex min-h-0 flex-1 flex-col overflow-y-auto lg:flex-row lg:overflow-hidden">
          <div className="relative h-[440px] min-h-0 min-w-0 shrink-0 border-b border-line lg:h-auto lg:flex-1 lg:border-b-0">
            <WorkflowCanvas restored={restored} />
          </div>
          <aside className="bg-panel/60 lg:min-h-0 lg:w-[390px] lg:shrink-0 lg:overflow-y-auto lg:border-l lg:border-line">
            <NodeInspector onRequestReset={() => setResetOpen(true)} />
          </aside>
        </div>

        <FlowNoticeBar />

        <CharacterPicker
          open={pickerOpen}
          characters={characters}
          candidates={content?.characters ?? []}
          contentImages={content?.images ?? []}
          selectedId={selectedCardId}
          selectedCandidateId={selectedCandidateId}
          loading={charactersLoading}
          error={charactersError}
          onRetry={() => void loadCharacters()}
          onSelect={(card) => {
            selectCard(card)
            closePicker()
          }}
          onSelectCandidate={(id) => {
            selectCandidate(id)
            closePicker()
          }}
          onClose={closePicker}
        />

        <Modal
          open={resetOpen}
          title="重新开始？"
          description="会清空本机保存的当前创作、解析结果和未保存的分镜；已创建的项目不会被删除。"
          onClose={() => setResetOpen(false)}
          footer={
            <>
              <Button data-dialog-initial-focus className="min-h-11" onClick={() => setResetOpen(false)}>
                取消
              </Button>
              <Button
                className="min-h-11"
                variant="danger"
                onClick={() => {
                  reset()
                  setResetOpen(false)
                }}
              >
                确认重新开始
              </Button>
            </>
          }
        >
          <p className="text-sm leading-6 text-ink-2">
            节点状态、解析结果和当前草稿会一起清空。已经保存到本机的项目仍然可以从「已有项目」或首页打开。
          </p>
        </Modal>
      </div>
    </MotionConfig>
  )
}
